import type { Prisma } from "../../../generated/prisma-target/client";
import { writeAuditLog } from "../../platform/audit";
import type { Actor } from "../../platform/auth";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError } from "../../platform/errors";
import { enqueueOutboxEvent } from "../../platform/outbox";
import { requireCapability } from "../identity/capabilities";
import { consumeStepUpGrant } from "../identity/stepUpService";
import {
  appendRecoveryLedger,
  collectedExpenseAmounts,
  computeLineRecoveries,
} from "../payroll/advanceService";
import { dayAmount, resolveRunSnapshot } from "../payroll/payrollService";
import type { MoneyOutReq, ReasonReq } from "./settlementSchemas";

type AnyDb = DbClient | TargetPrismaClient;

/**
 * PPL-04 final settlement (T33): a person's exit freezes their last pay into
 * a settlement row that a pay run can never touch again, then moves through
 * PENDING -> FINALISED -> PAID. Money is priced with the pay run's own
 * formula (payrollService) and its own recovery staging (advanceService);
 * nothing is recalculated here.
 */

export type SettlementItemDto = {
  readonly kind: string;
  readonly description: string;
  readonly workDate?: string;
  readonly amountPaise: number;
};

/** openapi.yaml `Settlement` — the only fields the contract exposes. */
export type SettlementDto = {
  readonly id: string;
  readonly employeeId: string;
  readonly lastWorkingDate: string;
  readonly status: string;
  readonly items: readonly SettlementItemDto[];
  readonly netPaise: number;
  readonly fileId?: string;
  readonly version: number;
};

/**
 * What is frozen in `settlement.snapshot`: the priced items plus the exit
 * facts. `finalisedReason` is added once, when the settlement is frozen.
 */
type SettlementSnapshot = {
  readonly employeeId: string;
  readonly lastWorkingDate: string;
  readonly reason: string;
  readonly note?: string;
  readonly policyVersion: string;
  readonly items: readonly SettlementItemDto[];
  readonly netPaise: number;
  readonly finalisedReason?: string;
};

type SettlementRow = {
  readonly id: string;
  readonly employee_id: string;
  readonly last_working_date: Date;
  readonly status: string;
  readonly snapshot: unknown;
  readonly net_paise: bigint;
  readonly payment_reference: string | null;
  readonly paid_at: Date | null;
  readonly file_id: string | null;
  readonly version: number;
};

export type SettlementMutationContext = {
  readonly requestId: string;
  readonly sessionId: string | null;
  readonly stepUpGrant: string | null;
  readonly rootPrisma: TargetPrismaClient;
};

export type ExitSettlementInput = {
  readonly orgId: string;
  readonly actorId: string;
  readonly requestId: string;
  readonly employeeId: string;
  readonly lastWorkingDate: string;
  readonly reason: string;
  readonly note?: string;
};

function formatDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function readSnapshot(value: unknown): SettlementSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new DomainError("INTERNAL_ERROR", "Settlement snapshot is missing.");
  }
  const candidate = value as Partial<SettlementSnapshot>;
  if (!Array.isArray(candidate.items) || typeof candidate.netPaise !== "number") {
    throw new DomainError(
      "INTERNAL_ERROR",
      "Settlement snapshot is malformed.",
    );
  }
  return candidate as SettlementSnapshot;
}

function toDto(row: SettlementRow): SettlementDto {
  const snapshot = readSnapshot(row.snapshot);
  return {
    id: row.id,
    employeeId: row.employee_id,
    lastWorkingDate: formatDate(row.last_working_date),
    status: row.status,
    items: snapshot.items,
    netPaise: Number(row.net_paise),
    ...(row.file_id ? { fileId: row.file_id } : {}),
    version: row.version,
  };
}

async function findVisibleSettlement(
  db: AnyDb,
  actor: Actor,
  settlementId: string,
): Promise<SettlementRow | null> {
  const row = await db.settlement.findFirst({
    where: { id: settlementId },
    include: { user_account: { select: { org_id: true } } },
  });
  if (!row || row.user_account.org_id !== actor.orgId) {
    return null;
  }
  return row;
}

async function denyStepUp(
  context: SettlementMutationContext,
  actor: Actor,
  action: string,
  entityId: string,
): Promise<void> {
  await writeAuditLog(context.rootPrisma, {
    orgId: actor.orgId,
    actorId: actor.id,
    action,
    entityType: "settlement",
    entityId,
    result: "DENY",
    metadata: { reason: "step_up_required" },
    requestId: context.requestId,
  });
}

// ---------------------------------------------------------------------------
// getSettlement — GET /settlements/{id} (no step-up, no idempotency)
// ---------------------------------------------------------------------------

export async function getSettlement(
  db: AnyDb,
  actor: Actor,
  settlementId: string,
): Promise<SettlementDto> {
  requireCapability(actor, "settlement.exit");
  const row = await findVisibleSettlement(db, actor, settlementId);
  if (!row) {
    throw new DomainError("NOT_FOUND", "Settlement was not found.");
  }
  return toDto(row);
}

// ---------------------------------------------------------------------------
// exitPerson's money side: claim the last days exactly once (T33-01)
// ---------------------------------------------------------------------------

type StagedItem = {
  readonly item: SettlementItemDto;
  readonly attendanceDayId?: string;
  readonly recoveryId?: string;
};

/**
 * Prices every day the person still has through their last working date with
 * the pay run's own policy snapshot, stages the outstanding recoveries under
 * the same cap, freezes the result and claims each day once through
 * `pay_line_item(settlement_id, …)`. `ux_item_day` is what keeps a later pay
 * run from paying the same day again.
 *
 * The caller must already hold the recovery advisory lock (same lock order
 * as draftPayRun: period first, recovery second).
 */
export async function createSettlementForExit(
  tx: DbClient,
  input: ExitSettlementInput,
): Promise<SettlementDto> {
  const lastWorkingDate = dateOnly(input.lastWorkingDate);
  const snapshotPolicy = await resolveRunSnapshot(
    tx,
    input.orgId,
    input.lastWorkingDate,
  );

  // The same claim filter a pay run uses: a day with any live claim is gone.
  const days = await tx.attendance_day.findMany({
    where: {
      org_id: input.orgId,
      employee_id: input.employeeId,
      work_date: { lte: lastWorkingDate },
      pay_line_item: { none: { voided_at: null } },
    },
    orderBy: [{ work_date: "asc" }, { id: "asc" }],
    select: {
      id: true,
      employee_id: true,
      work_date: true,
      status: true,
      is_night_shift: true,
      cost_rate_paise: true,
      night_allowance_paise: true,
      other_allowance_paise: true,
    },
  });

  const staged: StagedItem[] = [];
  let gross = 0;
  for (const day of days) {
    const amount = dayAmount(day, snapshotPolicy.policy);
    gross += amount;
    staged.push({
      item: {
        kind: "BASE_PAY",
        description: "Base pay",
        workDate: formatDate(day.work_date),
        amountPaise: amount,
      },
      attendanceDayId: day.id,
    });
  }

  // PAY-01 formula again: gross, advance recovery under the cap, expense
  // recovery out of what is left, so the net never goes negative.
  const recoveries = await computeLineRecoveries(tx, {
    orgId: input.orgId,
    employeeId: input.employeeId,
    grossPaise: gross,
    periodEnd: lastWorkingDate,
    capPercent: snapshotPolicy.capPercent,
    lockRows: true,
  });
  for (const recovery of recoveries.items) {
    staged.push({
      item: {
        kind: recovery.kind,
        description: recovery.description,
        amountPaise: recovery.amountPaise,
      },
      ...(recovery.recoveryId ? { recoveryId: recovery.recoveryId } : {}),
    });
  }

  const items = staged.map((entry) => entry.item);
  const netPaise = recoveries.netPaise;
  const snapshot: SettlementSnapshot = {
    employeeId: input.employeeId,
    lastWorkingDate: input.lastWorkingDate,
    reason: input.reason,
    ...(input.note ? { note: input.note } : {}),
    policyVersion: snapshotPolicy.policyVersion,
    items,
    netPaise,
  };

  let created: SettlementRow;
  try {
    created = await tx.settlement.create({
      data: {
        employee_id: input.employeeId,
        last_working_date: lastWorkingDate,
        status: "PENDING",
        snapshot: snapshot as Prisma.InputJsonValue,
        net_paise: BigInt(netPaise),
        version: 1,
      },
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new DomainError(
        "CONFLICT",
        "A settlement already exists for this person and last working date.",
      );
    }
    throw error;
  }

  try {
    for (const entry of staged) {
      await tx.pay_line_item.create({
        data: {
          settlement_id: created.id,
          kind: entry.item.kind,
          ...(entry.attendanceDayId
            ? { attendance_day_id: entry.attendanceDayId }
            : {}),
          ...(entry.recoveryId ? { recovery_id: entry.recoveryId } : {}),
          amount_paise: BigInt(entry.item.amountPaise),
          description: entry.item.description,
        },
      });
    }
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      // ux_item_day: another claim took a day between our read and here.
      throw new DomainError(
        "CONFLICT",
        "One of this person's days was claimed by another request.",
      );
    }
    throw error;
  }

  return toDto(created);
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

// ---------------------------------------------------------------------------
// finaliseSettlement — POST /settlements/{id}/finalise
// ---------------------------------------------------------------------------

/**
 * PENDING -> FINALISED: the claims made at exit become ledger money exactly
 * like locking a pay run settles its staged recoveries, fully collected
 * expense recoveries close, and the settlement statement PDF is queued.
 */
export async function finaliseSettlement(
  tx: DbClient,
  actor: Actor,
  settlementId: string,
  input: ReasonReq,
  context: SettlementMutationContext,
): Promise<SettlementDto> {
  const row = await findVisibleSettlement(tx, actor, settlementId);
  requireCapability(actor, "settlement.exit");
  if (!row) {
    throw new DomainError("NOT_FOUND", "Settlement was not found.");
  }
  if (!context.stepUpGrant) {
    await denyStepUp(context, actor, "settlement.finalise", settlementId);
    throw new DomainError(
      "STEP_UP_REQUIRED",
      "A valid X-Step-Up-Grant header is required.",
    );
  }
  if (row.status !== "PENDING") {
    throw new DomainError(
      "CONFLICT",
      "Only a pending settlement can be finalised.",
    );
  }
  if (row.version !== input.version) {
    throw new DomainError(
      "VERSION_CONFLICT",
      "Settlement was modified by another request.",
      { details: { current: { version: row.version, status: row.status } } },
    );
  }
  if (!context.sessionId) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  await consumeStepUpGrant(tx, {
    sessionId: context.sessionId,
    grant: context.stepUpGrant,
    action: "finaliseSettlement",
    resourceId: settlementId,
    orgId: actor.orgId,
    actorId: actor.id,
    requestId: context.requestId,
    onDeny: async (reason) => {
      await writeAuditLog(context.rootPrisma, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "settlement.finalise",
        entityType: "settlement",
        entityId: settlementId,
        result: "DENY",
        metadata: { reason },
        requestId: context.requestId,
      });
    },
  });

  const snapshot = readSnapshot(row.snapshot);

  // Advances: one RECOVERY ledger entry per outstanding advance, pointing at
  // this settlement instead of a pay line. The claims made at exit are the
  // source of truth — the same rows settleRunRecoveries reads for a run.
  const recoveryItems = await tx.pay_line_item.findMany({
    where: {
      settlement_id: row.id,
      voided_at: null,
      kind: { in: ["ADVANCE_RECOVERY", "EXPENSE_RECOVERY"] },
    },
    select: { kind: true, amount_paise: true, recovery_id: true },
  });
  const advanceTotal = recoveryItems
    .filter((item) => item.kind === "ADVANCE_RECOVERY")
    .reduce((total, item) => total + Math.abs(Number(item.amount_paise)), 0);
  if (advanceTotal > 0) {
    await appendRecoveryLedger(tx, {
      orgId: actor.orgId,
      employeeId: row.employee_id,
      amountPaise: advanceTotal,
      payLineId: null,
      actorId: actor.id,
      settlementId: row.id,
      note: "Recovered through a final settlement",
    });
  }

  // Expense recoveries: fully collected rows close as RECOVERED, the same
  // rule settleRunRecoveries applies when a run locks.
  const expenseIds = [
    ...new Set(
      recoveryItems
        .filter((item) => item.kind === "EXPENSE_RECOVERY" && item.recovery_id)
        .map((item) => item.recovery_id!),
    ),
  ];
  if (expenseIds.length > 0) {
    const collected = await collectedExpenseAmounts(tx, expenseIds);
    for (const recoveryId of expenseIds) {
      const recovery = await tx.expense_recovery.findFirst({
        where: { id: recoveryId, employee_id: row.employee_id },
      });
      if (
        recovery &&
        recovery.status === "APPROVED" &&
        (collected.get(recoveryId) ?? 0) >= Number(recovery.amount_paise)
      ) {
        await tx.expense_recovery.update({
          where: { id: recoveryId },
          data: { status: "RECOVERED" },
        });
      }
    }
  }

  const updated = await tx.settlement.updateMany({
    where: { id: row.id, status: "PENDING", version: input.version },
    data: {
      status: "FINALISED",
      version: { increment: 1 },
      snapshot: {
        ...snapshot,
        finalisedReason: input.reason,
      } as Prisma.InputJsonValue,
    },
  });
  if (updated.count !== 1) {
    throw new DomainError(
      "VERSION_CONFLICT",
      "Settlement was modified by another request.",
    );
  }

  await enqueueOutboxEvent(tx, {
    orgId: actor.orgId,
    eventType: "settlement.pdf",
    aggregateId: row.id,
    payload: { settlementId: row.id },
  });
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "settlement.finalise",
    entityType: "settlement",
    entityId: row.id,
    result: "ALLOW",
    metadata: { reason: input.reason, version: input.version },
    requestId: context.requestId,
  });

  const finalised = await tx.settlement.findUniqueOrThrow({
    where: { id: row.id },
  });
  return toDto(finalised);
}

// ---------------------------------------------------------------------------
// paySettlement — POST /settlements/{id}/pay
// ---------------------------------------------------------------------------

/**
 * FINALISED -> PAID: records the money out against the frozen amount. The
 * settlement never reprices; a replay returns the stored response.
 */
export async function paySettlement(
  tx: DbClient,
  actor: Actor,
  settlementId: string,
  input: MoneyOutReq,
  context: SettlementMutationContext,
): Promise<SettlementDto> {
  const row = await findVisibleSettlement(tx, actor, settlementId);
  requireCapability(actor, "settlement.exit");
  if (!row) {
    throw new DomainError("NOT_FOUND", "Settlement was not found.");
  }
  if (!context.stepUpGrant) {
    await denyStepUp(context, actor, "settlement.pay", settlementId);
    throw new DomainError(
      "STEP_UP_REQUIRED",
      "A valid X-Step-Up-Grant header is required.",
    );
  }
  if (row.status !== "FINALISED") {
    throw new DomainError(
      "CONFLICT",
      "Only a finalised settlement can be paid.",
    );
  }
  if (row.version !== input.version) {
    throw new DomainError(
      "VERSION_CONFLICT",
      "Settlement was modified by another request.",
      { details: { current: { version: row.version, status: row.status } } },
    );
  }
  if (!context.sessionId) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  await consumeStepUpGrant(tx, {
    sessionId: context.sessionId,
    grant: context.stepUpGrant,
    action: "paySettlement",
    resourceId: settlementId,
    orgId: actor.orgId,
    actorId: actor.id,
    requestId: context.requestId,
    onDeny: async (reason) => {
      await writeAuditLog(context.rootPrisma, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "settlement.pay",
        entityType: "settlement",
        entityId: settlementId,
        result: "DENY",
        metadata: { reason },
        requestId: context.requestId,
      });
    },
  });

  const updated = await tx.settlement.updateMany({
    where: { id: row.id, status: "FINALISED", version: input.version },
    data: {
      status: "PAID",
      payment_reference: input.reference,
      paid_at: dateOnly(input.paidOn),
      version: { increment: 1 },
    },
  });
  if (updated.count !== 1) {
    throw new DomainError(
      "VERSION_CONFLICT",
      "Settlement was modified by another request.",
    );
  }
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "settlement.pay",
    entityType: "settlement",
    entityId: row.id,
    result: "ALLOW",
    metadata: {
      paidOn: input.paidOn,
      reference: input.reference,
      version: input.version,
    },
    requestId: context.requestId,
  });

  const paid = await tx.settlement.findUniqueOrThrow({
    where: { id: row.id },
  });
  return toDto(paid);
}
