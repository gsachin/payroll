import { writeAuditLog } from "../../platform/audit";
import type { Actor } from "../../platform/auth";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError } from "../../platform/errors";
import { requireCapability } from "../identity/capabilities";
import { consumeStepUpGrant } from "../identity/stepUpService";
import {
  DEFAULT_ADVANCE_RECOVERY_CAP_PERCENT,
  calculateAdvanceRecovery,
} from "../policy/rules";
import {
  decodeAdvanceCursor,
  encodeAdvanceCursor,
  type AdvanceAdjustReq,
  type AdvanceDto,
  type AdvanceListPage,
  type AdvanceListQuery,
  type AdvanceReq,
  type RecoveryDto,
  type RecoveryListPage,
  type RecoveryReq,
} from "./advanceSchemas";

type AnyDb = DbClient | TargetPrismaClient;

const DEFAULT_LIMIT = 50;

export type AdvanceMutationContext = {
  readonly requestId: string;
  readonly sessionId: string | null;
  readonly stepUpGrant?: string | null;
  readonly rootPrisma: TargetPrismaClient;
};

type AdvanceRow = {
  readonly id: string;
  readonly org_id: string;
  readonly employee_id: string;
  readonly amount_paise: bigint;
  readonly given_on: Date;
};

type RecoveryRow = {
  readonly id: string;
  readonly employee_id: string;
  readonly category: string;
  readonly amount_paise: bigint;
  readonly effective_date: Date;
  readonly reason: string;
  readonly status: string;
};

type AdvanceBalance = {
  readonly row: AdvanceRow;
  readonly givenPaise: number;
  readonly repaidPaise: number;
  readonly outstandingPaise: number;
};

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function formatDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function toAdvanceDto(balance: AdvanceBalance): AdvanceDto {
  return {
    id: balance.row.id,
    employeeId: balance.row.employee_id,
    givenPaise: balance.givenPaise,
    repaidPaise: balance.repaidPaise,
    outstandingPaise: balance.outstandingPaise,
    givenOn: formatDate(balance.row.given_on),
  };
}

function toRecoveryDto(row: RecoveryRow): RecoveryDto {
  return {
    id: row.id,
    employeeId: row.employee_id,
    category: row.category,
    amountPaise: Number(row.amount_paise),
    effectiveDate: formatDate(row.effective_date),
    reason: row.reason,
    status: row.status,
  };
}

/**
 * PAY-03/04: the ledger is the only balance source, so every read of an
 * organisation's outstanding money runs under one advisory lock. Drafts take
 * their period lock first and this one second, so the lock order is the same
 * everywhere and two concurrent drafts can never both claim the same paise.
 */
export async function acquireRecoveryLock(
  db: AnyDb,
  orgId: string,
): Promise<void> {
  await db.$queryRaw`
    SELECT pg_advisory_xact_lock(
      hashtextextended(${"payroll:recovery:" + orgId}, 0)
    ) IS NULL AS locked
  `;
}

/** R-06: 25% of gross by default, policy-configurable 0-100. */
export function resolveAdvanceRecoveryCapPercent(
  rules: Record<string, unknown>,
): number {
  const value = rules.advanceRecoveryCapPercent;
  if (value === undefined) {
    return DEFAULT_ADVANCE_RECOVERY_CAP_PERCENT;
  }
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > 100
  ) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "advanceRecoveryCapPercent must be an integer between 0 and 100.",
    );
  }
  return value;
}

/**
 * Claims already staged by other draft runs of this organisation: they are
 * not ledger rows yet, but the money is no longer available to a second run.
 */
async function pendingAdvanceClaims(
  db: AnyDb,
  orgId: string,
  employeeId: string,
  excludePayRunId?: string,
): Promise<number> {
  const rows = await db.pay_line_item.findMany({
    where: {
      kind: "ADVANCE_RECOVERY",
      voided_at: null,
      pay_line: {
        employee_id: employeeId,
        pay_run: {
          org_id: orgId,
          status: "DRAFT",
          ...(excludePayRunId ? { id: { not: excludePayRunId } } : {}),
        },
      },
    },
    select: { amount_paise: true },
  });
  return rows.reduce(
    (total, row) => total + Math.abs(Number(row.amount_paise)),
    0,
  );
}

async function pendingClaimsByEmployee(
  db: AnyDb,
  orgId: string,
  employeeIds: readonly string[],
): Promise<Map<string, number>> {
  const output = new Map<string, number>();
  if (employeeIds.length === 0) {
    return output;
  }
  const rows = await db.pay_line_item.findMany({
    where: {
      kind: "ADVANCE_RECOVERY",
      voided_at: null,
      pay_line: {
        employee_id: { in: [...employeeIds] },
        pay_run: { org_id: orgId, status: "DRAFT" },
      },
    },
    select: { amount_paise: true, pay_line: { select: { employee_id: true } } },
  });
  for (const row of rows) {
    if (!row.pay_line) continue;
    const employeeId = row.pay_line.employee_id;
    output.set(
      employeeId,
      (output.get(employeeId) ?? 0) + Math.abs(Number(row.amount_paise)),
    );
  }
  return output;
}

function allocationOrder(a: AdvanceRow, b: AdvanceRow): number {
  const byDate = a.given_on.getTime() - b.given_on.getTime();
  return byDate !== 0 ? byDate : compareStrings(a.id, b.id);
}

/**
 * Given / repaid / outstanding per advance, oldest-first allocation: a
 * pending draft claim consumes the oldest advance's balance first, exactly
 * like the draft that staged it did.
 */
async function balanceRows(
  db: AnyDb,
  advances: readonly AdvanceRow[],
  orgId: string,
): Promise<AdvanceBalance[]> {
  if (advances.length === 0) {
    return [];
  }
  const entries = await db.advance_ledger_entry.findMany({
    where: { advance_id: { in: advances.map((row) => row.id) } },
    select: { advance_id: true, delta_paise: true },
  });
  const stats = new Map<string, { net: number; given: number }>();
  for (const entry of entries) {
    if (!entry.advance_id) continue;
    const delta = Number(entry.delta_paise);
    const current = stats.get(entry.advance_id) ?? { net: 0, given: 0 };
    current.net += delta;
    if (delta > 0) current.given += delta;
    stats.set(entry.advance_id, current);
  }
  const byEmployee = new Map<string, AdvanceRow[]>();
  for (const row of [...advances].sort(allocationOrder)) {
    const list = byEmployee.get(row.employee_id) ?? [];
    list.push(row);
    byEmployee.set(row.employee_id, list);
  }
  const pending = await pendingClaimsByEmployee(
    db,
    orgId,
    [...byEmployee.keys()],
  );
  const outstandingByAdvance = new Map<string, number>();
  for (const [employeeId, rows] of byEmployee) {
    const ledgerNet = rows.reduce(
      (total, row) => total + (stats.get(row.id)?.net ?? 0),
      0,
    );
    let available = Math.max(0, ledgerNet - (pending.get(employeeId) ?? 0));
    for (const row of rows) {
      const net = Math.max(0, stats.get(row.id)?.net ?? 0);
      const outstanding = Math.min(net, available);
      available -= outstanding;
      outstandingByAdvance.set(row.id, outstanding);
    }
  }
  return advances.map((row) => {
    const rowStats = stats.get(row.id) ?? { net: 0, given: 0 };
    const outstanding = outstandingByAdvance.get(row.id) ?? 0;
    return {
      row,
      givenPaise: rowStats.given,
      outstandingPaise: outstanding,
      repaidPaise: rowStats.given - outstanding,
    };
  });
}

function pageOf<T, R>(
  rows: readonly T[],
  cursor: { t: string; i: string } | null,
  limit: number,
  key: (row: T) => { t: string; i: string },
  toDto: (row: T) => R,
): { data: R[]; meta: { hasMore: boolean; nextCursor?: string } } {
  const after = cursor
    ? rows.filter((row) => {
        const current = key(row);
        return (
          current.t < cursor.t ||
          (current.t === cursor.t && current.i < cursor.i)
        );
      })
    : [...rows];
  const page = after.slice(0, limit);
  const hasMore = after.length > limit;
  const last = page[page.length - 1];
  return {
    data: page.map(toDto),
    meta: {
      hasMore,
      ...(hasMore && last
        ? { nextCursor: encodeAdvanceCursor(key(last)) }
        : {}),
    },
  };
}

/** PAY-03: every advance of this organisation, newest first. */
export async function listAdvances(
  db: AnyDb,
  actor: Actor,
  query: AdvanceListQuery,
): Promise<AdvanceListPage> {
  requireCapability(actor, "advances.manage");
  const rows = await db.advance.findMany({
    where: { org_id: actor.orgId },
    orderBy: [{ given_on: "desc" }, { id: "desc" }],
  });
  const balances = await balanceRows(db, rows, actor.orgId);
  return pageOf(
    balances,
    query.cursor ? decodeAdvanceCursor(query.cursor) : null,
    query.limit ?? DEFAULT_LIMIT,
    (balance) => ({
      t: formatDate(balance.row.given_on),
      i: balance.row.id,
    }),
    toAdvanceDto,
  );
}

/** PAY-04: the caller's own advances only; other people never appear. */
export async function listMyAdvances(
  db: AnyDb,
  actor: Actor,
  query: AdvanceListQuery,
): Promise<AdvanceListPage> {
  requireCapability(actor, "advances.manage");
  const rows = await db.advance.findMany({
    where: { org_id: actor.orgId, employee_id: actor.id },
    orderBy: [{ given_on: "desc" }, { id: "desc" }],
  });
  const balances = await balanceRows(db, rows, actor.orgId);
  return pageOf(
    balances,
    query.cursor ? decodeAdvanceCursor(query.cursor) : null,
    query.limit ?? DEFAULT_LIMIT,
    (balance) => ({
      t: formatDate(balance.row.given_on),
      i: balance.row.id,
    }),
    toAdvanceDto,
  );
}

/**
 * PAY-03: batch advance, one advance plus one GIVEN ledger entry per person.
 * Entity lookups answer 404 before the step-up precondition, so a wrong id
 * never tells the caller whether a grant would have been accepted.
 */
export async function giveAdvance(
  tx: DbClient,
  actor: Actor,
  input: AdvanceReq,
  context: AdvanceMutationContext,
): Promise<AdvanceDto[]> {
  requireCapability(actor, "advances.manage");
  const employeeIds = [...new Set(input.employeeIds)];
  const employees = await tx.user_account.findMany({
    where: { id: { in: employeeIds }, org_id: actor.orgId },
    select: { id: true },
  });
  if (employees.length !== employeeIds.length) {
    throw new DomainError("NOT_FOUND", "Employee was not found.");
  }
  if (input.clientId) {
    const client = await tx.client.findFirst({
      where: { id: input.clientId, org_id: actor.orgId },
      select: { id: true },
    });
    if (!client) {
      throw new DomainError("NOT_FOUND", "Client was not found.");
    }
  }
  if (input.projectId) {
    const project = await tx.project.findFirst({
      where: { id: input.projectId, org_id: actor.orgId },
      select: { id: true },
    });
    if (!project) {
      throw new DomainError("NOT_FOUND", "Project was not found.");
    }
  }
  if (!context.stepUpGrant) {
    await writeAuditLog(context.rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "advance.give",
      entityType: "advance",
      entityId: null,
      result: "DENY",
      metadata: { reason: "step_up_required", employeeIds },
      requestId: context.requestId,
    });
    throw new DomainError(
      "STEP_UP_REQUIRED",
      "A valid X-Step-Up-Grant header is required.",
    );
  }
  if (!context.sessionId) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  await acquireRecoveryLock(tx, actor.orgId);
  await consumeStepUpGrant(tx, {
    sessionId: context.sessionId,
    grant: context.stepUpGrant,
    action: "giveAdvance",
    resourceId: undefined,
    orgId: actor.orgId,
    actorId: actor.id,
    requestId: context.requestId,
    onDeny: async (reason) => {
      await writeAuditLog(context.rootPrisma, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "advance.give",
        entityType: "advance",
        entityId: null,
        result: "DENY",
        metadata: { reason, employeeIds },
        requestId: context.requestId,
      });
    },
  });
  const createdIds: string[] = [];
  for (const employeeId of employeeIds) {
    const advance = await tx.advance.create({
      data: {
        org_id: actor.orgId,
        employee_id: employeeId,
        client_id: input.clientId ?? null,
        project_id: input.projectId ?? null,
        amount_paise: BigInt(input.amountPaise),
        given_on: dateOnly(input.givenOn),
        note: input.note ?? null,
        created_by: actor.id,
      },
    });
    await tx.advance_ledger_entry.create({
      data: {
        advance_id: advance.id,
        employee_id: employeeId,
        entry_type: "GIVEN",
        delta_paise: BigInt(input.amountPaise),
        note: input.note ?? null,
        created_by: actor.id,
      },
    });
    createdIds.push(advance.id);
  }
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "advance.give",
    entityType: "advance",
    entityId: null,
    result: "ALLOW",
    metadata: {
      employeeIds,
      amountPaise: input.amountPaise,
      givenOn: input.givenOn,
    },
    requestId: context.requestId,
  });
  const created = await tx.advance.findMany({
    where: { id: { in: createdIds } },
  });
  const byId = new Map(created.map((row) => [row.id, row]));
  const ordered = createdIds.map((id) => byId.get(id)!);
  const balances = await balanceRows(tx, ordered, actor.orgId);
  return balances.map(toAdvanceDto);
}

/**
 * PAY-03/R-06: a positive delta adds to what is owed, a negative one waives
 * part of it; both are append-only ledger entries with step-up and audit.
 */
export async function adjustAdvance(
  tx: DbClient,
  actor: Actor,
  advanceId: string,
  input: AdvanceAdjustReq,
  context: AdvanceMutationContext,
): Promise<AdvanceDto> {
  requireCapability(actor, "advances.manage");
  const advance = await tx.advance.findFirst({
    where: { id: advanceId, org_id: actor.orgId },
  });
  if (!advance) {
    throw new DomainError("NOT_FOUND", "Advance was not found.");
  }
  if (!context.stepUpGrant) {
    await writeAuditLog(context.rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "advance.adjust",
      entityType: "advance",
      entityId: advanceId,
      result: "DENY",
      metadata: { reason: "step_up_required" },
      requestId: context.requestId,
    });
    throw new DomainError(
      "STEP_UP_REQUIRED",
      "A valid X-Step-Up-Grant header is required.",
    );
  }
  if (!context.sessionId) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  await acquireRecoveryLock(tx, actor.orgId);
  await consumeStepUpGrant(tx, {
    sessionId: context.sessionId,
    grant: context.stepUpGrant,
    action: "adjustAdvance",
    resourceId: advanceId,
    orgId: actor.orgId,
    actorId: actor.id,
    requestId: context.requestId,
    onDeny: async (reason) => {
      await writeAuditLog(context.rootPrisma, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "advance.adjust",
        entityType: "advance",
        entityId: advanceId,
        result: "DENY",
        metadata: { reason },
        requestId: context.requestId,
      });
    },
  });
  await tx.advance_ledger_entry.create({
    data: {
      advance_id: advance.id,
      employee_id: advance.employee_id,
      entry_type: input.deltaPaise > 0 ? "ADJUSTMENT" : "WAIVER",
      delta_paise: BigInt(input.deltaPaise),
      note: input.note,
      created_by: actor.id,
    },
  });
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "advance.adjust",
    entityType: "advance",
    entityId: advance.id,
    result: "ALLOW",
    metadata: { deltaPaise: input.deltaPaise, note: input.note },
    requestId: context.requestId,
  });
  const balances = await balanceRows(tx, [advance], actor.orgId);
  return toAdvanceDto(balances[0]!);
}

/** R-05: approved recoveries of this organisation, newest first. */
export async function listRecoveries(
  db: AnyDb,
  actor: Actor,
  query: AdvanceListQuery,
): Promise<RecoveryListPage> {
  requireCapability(actor, "advances.manage");
  const employees = await db.user_account.findMany({
    where: { org_id: actor.orgId },
    select: { id: true },
  });
  const rows =
    employees.length === 0
      ? []
      : await db.expense_recovery.findMany({
          where: { employee_id: { in: employees.map((entry) => entry.id) } },
          orderBy: [{ effective_date: "desc" }, { id: "desc" }],
        });
  return pageOf(
    rows,
    query.cursor ? decodeAdvanceCursor(query.cursor) : null,
    query.limit ?? DEFAULT_LIMIT,
    (row) => ({ t: formatDate(row.effective_date), i: row.id }),
    toRecoveryDto,
  );
}

/** R-05: an approved recovery; collection happens in the pay run, capped. */
export async function createRecovery(
  tx: DbClient,
  actor: Actor,
  input: RecoveryReq,
  context: AdvanceMutationContext,
): Promise<RecoveryDto> {
  requireCapability(actor, "advances.manage");
  const employee = await tx.user_account.findFirst({
    where: { id: input.employeeId, org_id: actor.orgId },
    select: { id: true },
  });
  if (!employee) {
    throw new DomainError("NOT_FOUND", "Employee was not found.");
  }
  if (!context.stepUpGrant) {
    await writeAuditLog(context.rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "recovery.create",
      entityType: "expense_recovery",
      entityId: null,
      result: "DENY",
      metadata: { reason: "step_up_required", employeeId: input.employeeId },
      requestId: context.requestId,
    });
    throw new DomainError(
      "STEP_UP_REQUIRED",
      "A valid X-Step-Up-Grant header is required.",
    );
  }
  if (!context.sessionId) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  await acquireRecoveryLock(tx, actor.orgId);
  await consumeStepUpGrant(tx, {
    sessionId: context.sessionId,
    grant: context.stepUpGrant,
    action: "createRecovery",
    resourceId: undefined,
    orgId: actor.orgId,
    actorId: actor.id,
    requestId: context.requestId,
    onDeny: async (reason) => {
      await writeAuditLog(context.rootPrisma, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "recovery.create",
        entityType: "expense_recovery",
        entityId: null,
        result: "DENY",
        metadata: { reason, employeeId: input.employeeId },
        requestId: context.requestId,
      });
    },
  });
  const created = await tx.expense_recovery.create({
    data: {
      employee_id: input.employeeId,
      category: input.category,
      amount_paise: BigInt(input.amountPaise),
      effective_date: dateOnly(input.effectiveDate),
      reason: input.reason,
      approved_by: actor.id,
    },
  });
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "recovery.create",
    entityType: "expense_recovery",
    entityId: created.id,
    result: "ALLOW",
    metadata: {
      employeeId: input.employeeId,
      amountPaise: input.amountPaise,
      category: input.category,
    },
    requestId: context.requestId,
  });
  return toRecoveryDto(created);
}

// ---------------------------------------------------------------------------
// Recovery staging for pay runs (draft, lock, void, preview)
// ---------------------------------------------------------------------------

export type RecoveryItem = {
  readonly kind: "ADVANCE_RECOVERY" | "EXPENSE_RECOVERY";
  /** Negative: recoveries reduce the line's net. */
  readonly amountPaise: number;
  readonly description: string;
  readonly recoveryId?: string;
};

export type LineRecoveryStaging = {
  readonly items: readonly RecoveryItem[];
  readonly netPaise: number;
};

async function employeeOutstanding(
  db: AnyDb,
  orgId: string,
  employeeId: string,
  excludePayRunId?: string,
): Promise<number> {
  const advances = await db.advance.findMany({
    where: { org_id: orgId, employee_id: employeeId },
    select: { id: true },
  });
  if (advances.length === 0) {
    return 0;
  }
  const entries = await db.advance_ledger_entry.findMany({
    where: { advance_id: { in: advances.map((row) => row.id) } },
    select: { delta_paise: true },
  });
  const ledgerNet = entries.reduce(
    (total, entry) => total + Number(entry.delta_paise),
    0,
  );
  const pending = await pendingAdvanceClaims(
    db,
    orgId,
    employeeId,
    excludePayRunId,
  );
  return Math.max(0, ledgerNet - pending);
}

async function openExpenseRecoveries(
  db: AnyDb,
  input: {
    readonly employeeId: string;
    readonly periodEnd: Date;
    readonly lockRows: boolean;
  },
): Promise<RecoveryRow[]> {
  const effectiveOn = formatDate(input.periodEnd);
  if (input.lockRows) {
    const locked = await db.$queryRaw<Array<{ id: string }>>`
      SELECT er.id FROM expense_recovery er
      WHERE er.employee_id = ${input.employeeId}::uuid
        AND er.status = 'APPROVED'
        AND er.effective_date <= ${effectiveOn}::date
      ORDER BY er.effective_date, er.id
      FOR UPDATE
    `;
    if (locked.length === 0) {
      return [];
    }
    return db.expense_recovery.findMany({
      where: { id: { in: locked.map((row) => row.id) } },
      orderBy: [{ effective_date: "asc" }, { id: "asc" }],
    });
  }
  return db.expense_recovery.findMany({
    where: {
      employee_id: input.employeeId,
      status: "APPROVED",
      effective_date: { lte: dateOnly(effectiveOn) },
    },
    orderBy: [{ effective_date: "asc" }, { id: "asc" }],
  });
}

/** T33: exported so a finalised settlement can close fully collected rows. */
export async function collectedExpenseAmounts(
  db: AnyDb,
  recoveryIds: readonly string[],
  excludePayRunId?: string,
): Promise<Map<string, number>> {
  const output = new Map<string, number>();
  if (recoveryIds.length === 0) {
    return output;
  }
  const rows = await db.pay_line_item.findMany({
    where: {
      kind: "EXPENSE_RECOVERY",
      voided_at: null,
      recovery_id: { in: [...recoveryIds] },
      ...(excludePayRunId
        ? { pay_line: { pay_run: { id: { not: excludePayRunId } } } }
        : {}),
    },
    select: { recovery_id: true, amount_paise: true },
  });
  for (const row of rows) {
    if (!row.recovery_id) continue;
    output.set(
      row.recovery_id,
      (output.get(row.recovery_id) ?? 0) +
        Math.abs(Number(row.amount_paise)),
    );
  }
  return output;
}

/**
 * PAY-01 formula: gross, then advance recovery under the R-06 cap, then
 * expense recovery out of what is left, so the net never goes below zero.
 * Any uncollected balance stays in the ledger for the next run.
 */
export async function computeLineRecoveries(
  db: AnyDb,
  input: {
    readonly orgId: string;
    readonly employeeId: string;
    readonly grossPaise: number;
    readonly periodEnd: Date;
    readonly capPercent: number;
    readonly payRunId?: string;
    readonly lockRows: boolean;
  },
): Promise<LineRecoveryStaging> {
  if (input.grossPaise <= 0) {
    return { items: [], netPaise: 0 };
  }
  const items: RecoveryItem[] = [];
  const outstanding = await employeeOutstanding(
    db,
    input.orgId,
    input.employeeId,
    input.payRunId,
  );
  const advance = calculateAdvanceRecovery({
    grossPaise: input.grossPaise,
    outstandingPaise: outstanding,
    capPercent: input.capPercent,
  });
  if (advance.recoveryPaise > 0) {
    items.push({
      kind: "ADVANCE_RECOVERY",
      amountPaise: -advance.recoveryPaise,
      description: "Advance recovery",
    });
  }
  let budget = advance.netPaise;
  const open = await openExpenseRecoveries(db, input);
  if (open.length > 0) {
    const collected = await collectedExpenseAmounts(
      db,
      open.map((row) => row.id),
      input.payRunId,
    );
    for (const row of open) {
      if (budget <= 0) break;
      const remaining =
        Number(row.amount_paise) - (collected.get(row.id) ?? 0);
      if (remaining <= 0) continue;
      const take = Math.min(remaining, budget);
      budget -= take;
      items.push({
        kind: "EXPENSE_RECOVERY",
        amountPaise: -take,
        description: `Expense recovery: ${row.category}`,
        recoveryId: row.id,
      });
    }
  }
  return { items, netPaise: budget };
}

/**
 * T33: a final settlement recovers advances the same way a locked pay run
 * does; the row just points at the settlement instead of a pay line.
 */
export async function appendRecoveryLedger(
  tx: DbClient,
  input: {
    readonly orgId: string;
    readonly employeeId: string;
    readonly amountPaise: number;
    readonly payLineId: string | null;
    readonly actorId: string;
    readonly settlementId?: string | null;
    readonly note?: string;
  },
): Promise<void> {
  const advances = await tx.advance.findMany({
    where: { org_id: input.orgId, employee_id: input.employeeId },
    orderBy: [{ given_on: "asc" }, { id: "asc" }],
    select: { id: true },
  });
  if (advances.length === 0) {
    return;
  }
  const entries = await tx.advance_ledger_entry.findMany({
    where: { advance_id: { in: advances.map((row) => row.id) } },
    select: { advance_id: true, delta_paise: true },
  });
  const netByAdvance = new Map<string, number>();
  for (const entry of entries) {
    if (!entry.advance_id) continue;
    netByAdvance.set(
      entry.advance_id,
      (netByAdvance.get(entry.advance_id) ?? 0) + Number(entry.delta_paise),
    );
  }
  const note = input.note ?? "Recovered through a locked pay run";
  let remaining = input.amountPaise;
  for (const advance of advances) {
    if (remaining <= 0) break;
    const available = Math.max(0, netByAdvance.get(advance.id) ?? 0);
    const take = Math.min(remaining, available);
    if (take <= 0) continue;
    await tx.advance_ledger_entry.create({
      data: {
        advance_id: advance.id,
        employee_id: input.employeeId,
        entry_type: "RECOVERY",
        delta_paise: BigInt(-take),
        pay_line_id: input.payLineId,
        settlement_id: input.settlementId ?? null,
        note,
        created_by: input.actorId,
      },
    });
    remaining -= take;
  }
  if (remaining > 0) {
    await tx.advance_ledger_entry.create({
      data: {
        advance_id: advances[0]!.id,
        employee_id: input.employeeId,
        entry_type: "RECOVERY",
        delta_paise: BigInt(-remaining),
        pay_line_id: input.payLineId,
        settlement_id: input.settlementId ?? null,
        note,
        created_by: input.actorId,
      },
    });
  }
}

/**
 * PAY-01: locking converts the run's staged claims into ledger rows, so the
 * draft items stop being pending claims and nothing is subtracted twice.
 * Fully collected expense recoveries close as RECOVERED.
 */
export async function settleRunRecoveries(
  tx: DbClient,
  input: {
    readonly orgId: string;
    readonly runId: string;
    readonly actorId: string;
    readonly requestId: string;
  },
): Promise<void> {
  await acquireRecoveryLock(tx, input.orgId);
  const items = await tx.pay_line_item.findMany({
    where: {
      voided_at: null,
      kind: { in: ["ADVANCE_RECOVERY", "EXPENSE_RECOVERY"] },
      pay_line: { pay_run_id: input.runId },
    },
    select: {
      kind: true,
      amount_paise: true,
      recovery_id: true,
      pay_line_id: true,
      pay_line: { select: { employee_id: true } },
    },
  });
  const advanceByEmployee = new Map<
    string,
    { total: number; payLineId: string | null }
  >();
  const expenseRecoveryIds = new Set<string>();
  for (const item of items) {
    if (item.kind === "ADVANCE_RECOVERY") {
      if (!item.pay_line) continue;
      const current = advanceByEmployee.get(item.pay_line.employee_id) ?? {
        total: 0,
        payLineId: item.pay_line_id,
      };
      current.total += Math.abs(Number(item.amount_paise));
      advanceByEmployee.set(item.pay_line.employee_id, current);
    } else if (item.recovery_id) {
      expenseRecoveryIds.add(item.recovery_id);
    }
  }
  for (const [employeeId, claim] of advanceByEmployee) {
    await appendRecoveryLedger(tx, {
      orgId: input.orgId,
      employeeId,
      amountPaise: claim.total,
      payLineId: claim.payLineId,
      actorId: input.actorId,
    });
  }
  for (const recoveryId of expenseRecoveryIds) {
    const collected = await collectedExpenseAmounts(tx, [recoveryId]);
    const row = await tx.expense_recovery.findFirst({
      where: { id: recoveryId },
    });
    if (
      row &&
      row.status === "APPROVED" &&
      (collected.get(recoveryId) ?? 0) >= Number(row.amount_paise)
    ) {
      await tx.expense_recovery.update({
        where: { id: recoveryId },
        data: { status: "RECOVERED" },
      });
    }
  }
}

/**
 * Voiding a run gives the recovered advance money back: the ledger is
 * append-only, so a compensating REVERSAL row restores the balance while the
 * voided draft items stop counting as collected.
 */
export async function reverseRunRecoveryLedger(
  tx: DbClient,
  input: {
    readonly orgId: string;
    readonly runId: string;
    readonly actorId: string;
  },
): Promise<void> {
  await acquireRecoveryLock(tx, input.orgId);
  const entries = await tx.advance_ledger_entry.findMany({
    where: { entry_type: "RECOVERY", pay_line: { pay_run_id: input.runId } },
    select: {
      advance_id: true,
      employee_id: true,
      delta_paise: true,
      pay_line_id: true,
    },
  });
  for (const entry of entries) {
    await tx.advance_ledger_entry.create({
      data: {
        advance_id: entry.advance_id,
        employee_id: entry.employee_id,
        entry_type: "REVERSAL",
        delta_paise: -entry.delta_paise,
        pay_line_id: entry.pay_line_id,
        note: "Pay run voided; recovery reversed",
        created_by: input.actorId,
      },
    });
  }
}
