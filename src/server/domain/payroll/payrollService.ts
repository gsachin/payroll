import { createHash, randomUUID } from "node:crypto";

import type { Prisma } from "../../../generated/prisma-target/client";
import { writeAuditLog } from "../../platform/audit";
import type { Actor } from "../../platform/auth";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError } from "../../platform/errors";
import { enqueueOutboxEvent } from "../../platform/outbox";
import { getFileStorage } from "../files/storage";
import { requireCapability } from "../identity/capabilities";
import { consumeStepUpGrant } from "../identity/stepUpService";
import { resolveEffectivePolicy } from "../policy/policyService";
import {
  calculatePay,
  DEFAULT_POLICY_SNAPSHOT,
  istMonthBounds,
  type IstMonthBounds,
  type PolicySnapshot,
  type Rational,
} from "../policy/rules";
import {
  acquireRecoveryLock,
  computeLineRecoveries,
  resolveAdvanceRecoveryCapPercent,
  reverseRunRecoveryLedger,
  settleRunRecoveries,
} from "./advanceService";
import {
  decodeRunCursor,
  decodeSummaryCursor,
  encodeRunCursor,
  encodeSummaryCursor,
  type AdjustmentReq,
  type AdjustmentsQuery,
  type DraftPayRunReq,
  type LockPayRunReq,
  type MyPayslipsQuery,
  type PayLineReq,
  type PayrollSummaryQuery,
  type PayRunsQuery,
  type ReversePayLineReq,
  type VoidPayRunReq,
} from "./payrollSchemas";

const DEFAULT_LIMIT = 50;

type AnyDb = DbClient | TargetPrismaClient;

export type PayItemDto = {
  readonly kind: string;
  readonly description: string;
  readonly workDate?: string;
  readonly amountPaise: number;
};

export type PayLineDto = {
  readonly id: string;
  readonly employeeId: string;
  readonly name: string;
  readonly payableDays: number;
  readonly grossPaise: number;
  readonly netPaise: number;
  readonly status: string;
  readonly paidAt?: string;
  readonly bankLast4?: string;
  readonly payslipFileId?: string;
  readonly items: readonly PayItemDto[];
  readonly version: number;
};

export type PayRunDto = {
  readonly id: string;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly status: string;
  readonly lines: readonly PayLineDto[];
  readonly policyVersion: string;
  readonly unmarkedDays: number;
  readonly version: number;
};

export type AdjustmentDto = {
  readonly id: string;
  readonly employeeId: string;
  readonly amountPaise: number;
  readonly reason: string;
  readonly sourceChangeId?: string;
  readonly status: string;
};

export type PageMeta = {
  readonly hasMore: boolean;
  readonly nextCursor?: string;
};

export type PayrollPage<T> = {
  readonly data: readonly T[];
  readonly meta: PageMeta;
};

export type FileRefDto = {
  readonly fileId: string;
  readonly status: "READY";
};

export type PayrollMutationContext = {
  readonly requestId: string;
  readonly sessionId: string | null;
  readonly stepUpGrant?: string | null;
  readonly rootPrisma: TargetPrismaClient;
};

type PayRunRow = {
  readonly id: string;
  readonly org_id: string;
  readonly period_start: Date;
  readonly period_end: Date;
  readonly status: string;
  readonly policy_snapshot: unknown;
  readonly version: number;
};

type PayLineRow = {
  readonly id: string;
  readonly employee_id: string;
  readonly gross_paise: bigint;
  readonly net_paise: bigint;
  readonly status: string;
  readonly paid_at: Date | null;
  readonly bank_last4: string | null;
  readonly payslip_file_id: string | null;
  readonly version: number;
};

type DayRates = {
  readonly id: string;
  readonly employee_id: string;
  readonly work_date: Date;
  readonly status: string;
  readonly is_night_shift: boolean;
  readonly cost_rate_paise: bigint;
  readonly night_allowance_paise: bigint;
  readonly other_allowance_paise: bigint;
};

const DAY_RATE_SELECT = {
  id: true,
  employee_id: true,
  work_date: true,
  status: true,
  is_night_shift: true,
  cost_rate_paise: true,
  night_allowance_paise: true,
  other_allowance_paise: true,
} as const;

type PlacementWindow = {
  readonly id: string;
  readonly employee_id: string;
  readonly project_id: string;
  readonly start_date: Date;
  readonly end_date: Date | null;
  readonly weekly_off_days: number[];
};

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function formatDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function isoWeekday(value: Date): number {
  return value.getUTCDay() || 7;
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

// ---------------------------------------------------------------------------
// Policy snapshots stored on a pay run
// ---------------------------------------------------------------------------

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function toRational(entry: unknown): Rational | null {
  if (typeof entry === "number" && Number.isInteger(entry) && entry >= 0) {
    return { numerator: entry, denominator: 1 };
  }
  if (isPlainObject(entry)) {
    const { numerator, denominator } = entry as {
      numerator?: unknown;
      denominator?: unknown;
    };
    if (
      typeof numerator === "number" &&
      typeof denominator === "number" &&
      Number.isInteger(numerator) &&
      Number.isInteger(denominator) &&
      denominator > 0
    ) {
      return { numerator, denominator };
    }
  }
  return null;
}

function fractionsToRecord(value: unknown): Record<string, Rational> {
  const output: Record<string, Rational> = {};
  if (isPlainObject(value)) {
    for (const [status, entry] of Object.entries(value)) {
      const rational = toRational(entry);
      if (rational) {
        output[status] = rational;
      }
    }
  }
  return output;
}

function policyFromFractions(
  payDayFractions: unknown,
  billDayFractions: unknown,
): PolicySnapshot {
  const pay = fractionsToRecord(payDayFractions);
  const bill = fractionsToRecord(billDayFractions);
  return {
    payDayFractions:
      Object.keys(pay).length > 0 ? pay : DEFAULT_POLICY_SNAPSHOT.payDayFractions,
    billDayFractions:
      Object.keys(bill).length > 0
        ? bill
        : DEFAULT_POLICY_SNAPSHOT.billDayFractions,
  };
}

function snapshotFromStored(
  value: unknown,
): { readonly policyVersion: string; readonly policy: PolicySnapshot } {
  const stored = isPlainObject(value) ? value : {};
  const policyVersion =
    typeof stored.policyVersion === "string" && stored.policyVersion.length > 0
      ? stored.policyVersion
      : "unversioned";
  return {
    policyVersion,
    policy: policyFromFractions(stored.payDayFractions, stored.billDayFractions),
  };
}

type ResolvedSnapshot = {
  readonly policyVersion: string;
  readonly policy: PolicySnapshot;
  readonly stored: Record<string, unknown>;
  readonly capPercent: number;
};

/**
 * T33: the final settlement prices its days with exactly the same policy
 * resolution and day-amount formula a pay run would use.
 */
export async function resolveRunSnapshot(
  db: AnyDb,
  orgId: string,
  onDate: string,
): Promise<ResolvedSnapshot> {
  const resolved = await resolveEffectivePolicy(db, orgId, { onDate });
  const policyVersion =
    resolved.versionNo > 0 ? `v${resolved.versionNo}` : "unversioned";
  const stored = {
    policyVersion,
    payDayFractions: resolved.rules.payDayFractions ?? {},
    billDayFractions: resolved.rules.billDayFractions ?? {},
  };
  return {
    policyVersion,
    policy: policyFromFractions(stored.payDayFractions, stored.billDayFractions),
    stored,
    // T32/R-06: the recovery cap comes from the same policy resolution.
    capPercent: resolveAdvanceRecoveryCapPercent(resolved.rules),
  };
}

// ---------------------------------------------------------------------------
// Money: every amount is produced by calculatePay in rules.ts (integer paise)
// ---------------------------------------------------------------------------

/** T33: shared so a settlement prices a day exactly like a pay run does. */
export function dayAmount(day: DayRates, policy: PolicySnapshot): number {
  const result = calculatePay(
    {
      costRatePaise: 0,
      days: [
        {
          status: day.status,
          isNightShift: day.is_night_shift,
          costRatePaise: Number(day.cost_rate_paise),
          nightAllowancePaise: Number(day.night_allowance_paise),
          otherAllowancePaise: Number(day.other_allowance_paise),
        },
      ],
    },
    policy,
  );
  return result.lines[0]?.amountPaise ?? 0;
}

function fractionValue(
  fractions: Readonly<Record<string, Rational>>,
  status: string,
): number {
  const fraction = fractions[status];
  if (!fraction || fraction.denominator <= 0) {
    return 0;
  }
  return fraction.numerator / fraction.denominator;
}

// ---------------------------------------------------------------------------
// Expected (and therefore unmarked) working days — N-02/N-03
// ---------------------------------------------------------------------------

function expectedDates(
  placement: PlacementWindow,
  periodStart: Date,
  periodEnd: Date,
  holidays: ReadonlyMap<string, ReadonlySet<string | null>>,
): string[] {
  const dates: string[] = [];
  const startKey = formatDate(placement.start_date);
  const endKey = placement.end_date ? formatDate(placement.end_date) : null;
  for (
    let time = periodStart.getTime();
    time <= periodEnd.getTime();
    time += 86_400_000
  ) {
    const date = new Date(time);
    const key = formatDate(date);
    if (key < startKey) {
      continue;
    }
    if (endKey && key > endKey) {
      continue;
    }
    const holidayProjects = holidays.get(key);
    if (
      holidayProjects &&
      (holidayProjects.has(null) ||
        holidayProjects.has(placement.project_id))
    ) {
      continue;
    }
    if (placement.weekly_off_days.includes(isoWeekday(date))) {
      continue;
    }
    dates.push(key);
  }
  return dates;
}

async function loadPlacementWindows(
  db: AnyDb,
  orgId: string,
  periodStart: Date,
  periodEnd: Date,
): Promise<PlacementWindow[]> {
  return db.placement.findMany({
    where: {
      org_id: orgId,
      voided_at: null,
      start_date: { lte: periodEnd },
      OR: [{ end_date: null }, { end_date: { gte: periodStart } }],
    },
    select: {
      id: true,
      employee_id: true,
      project_id: true,
      start_date: true,
      end_date: true,
      weekly_off_days: true,
    },
  });
}

async function loadHolidayMap(
  db: AnyDb,
  orgId: string,
  periodStart: Date,
  periodEnd: Date,
  projectIds: readonly string[],
): Promise<Map<string, ReadonlySet<string | null>>> {
  const holidays = await db.holiday.findMany({
    where: {
      org_id: orgId,
      holiday_date: { gte: periodStart, lte: periodEnd },
      OR: [{ project_id: null }, { project_id: { in: [...projectIds] } }],
    },
    select: { holiday_date: true, project_id: true },
  });
  const map = new Map<string, Set<string | null>>();
  for (const holiday of holidays) {
    const key = formatDate(holiday.holiday_date);
    const projects = map.get(key) ?? new Set<string | null>();
    projects.add(holiday.project_id);
    map.set(key, projects);
  }
  return map;
}

/**
 * Days of the period that are expected to be marked but have no attendance
 * day row yet (LLD N-03): placement window minus holidays (N-02) minus the
 * placement's weekly off days, recomputed on every read.
 */
async function countUnmarkedDays(
  db: AnyDb,
  orgId: string,
  periodStart: string,
  periodEnd: string,
): Promise<number> {
  const start = dateOnly(periodStart);
  const end = dateOnly(periodEnd);
  const placements = await loadPlacementWindows(db, orgId, start, end);
  if (placements.length === 0) {
    return 0;
  }
  const projectIds = [
    ...new Set(placements.map((placement) => placement.project_id)),
  ];
  const [holidays, days] = await Promise.all([
    loadHolidayMap(db, orgId, start, end, projectIds),
    db.attendance_day.findMany({
      where: {
        org_id: orgId,
        placement_id: { in: placements.map((placement) => placement.id) },
        work_date: { gte: start, lte: end },
      },
      select: { placement_id: true, work_date: true },
    }),
  ]);
  const marked = new Set(
    days.map((day) => `${day.placement_id}|${formatDate(day.work_date)}`),
  );
  let unmarked = 0;
  for (const placement of placements) {
    for (const key of expectedDates(placement, start, end, holidays)) {
      if (!marked.has(`${placement.id}|${key}`)) {
        unmarked += 1;
      }
    }
  }
  return unmarked;
}

// ---------------------------------------------------------------------------
// Claiming days and staging attendance adjustments (LLD 3.2)
// ---------------------------------------------------------------------------

async function claimDays(
  db: AnyDb,
  orgId: string,
  periodEnd: Date,
  placementIds?: readonly string[],
): Promise<DayRates[]> {
  return db.attendance_day.findMany({
    where: {
      org_id: orgId,
      ...(placementIds ? { placement_id: { in: [...placementIds] } } : {}),
      work_date: { lte: periodEnd },
      pay_line_item: { none: { voided_at: null } },
    },
    orderBy: [{ work_date: "asc" }, { id: "asc" }],
    select: DAY_RATE_SELECT,
  });
}

type StagedAdjustment = {
  readonly day: DayRates;
  readonly amountPaise: number;
  readonly adjustmentId: string;
};

async function findOrCreateAdjustment(
  db: DbClient,
  actor: Actor,
  day: DayRates,
  delta: number,
): Promise<{ readonly id: string }> {
  const change = await db.attendance_change.findFirst({
    where: { attendance_day_id: day.id },
    orderBy: [{ created_at: "desc" }, { id: "desc" }],
    select: { id: true, reason: true },
  });
  if (change) {
    const existing = await db.pay_adjustment.findUnique({
      where: { source_change_id: change.id },
    });
    if (existing) {
      if (existing.amount_paise !== BigInt(delta)) {
        await db.pay_adjustment.update({
          where: { id: existing.id },
          data: { amount_paise: BigInt(delta) },
        });
      }
      return { id: existing.id };
    }
    const created = await db.pay_adjustment.create({
      data: {
        employee_id: day.employee_id,
        source_change_id: change.id,
        amount_paise: BigInt(delta),
        reason: change.reason,
        status: "PENDING",
        created_by: actor.id,
      },
    });
    return { id: created.id };
  }
  const existing = await db.pay_adjustment.findFirst({
    where: {
      employee_id: day.employee_id,
      source_change_id: null,
      status: "PENDING",
      amount_paise: BigInt(delta),
    },
    orderBy: { id: "asc" },
  });
  if (existing) {
    return { id: existing.id };
  }
  const created = await db.pay_adjustment.create({
    data: {
      employee_id: day.employee_id,
      source_change_id: null,
      amount_paise: BigInt(delta),
      reason: "Attendance correction",
      status: "PENDING",
      created_by: actor.id,
    },
  });
  return { id: created.id };
}

/**
 * A day whose BASE_PAY is frozen in a locked or paid run and whose current
 * attendance is worth more than what was claimed carries the difference into
 * this draft as an ADJUSTMENT item, staged once as a `pay_adjustment` row and
 * reused on every recalculation (FX-06: paid exactly once).
 */
async function stageAdjustments(
  db: DbClient,
  actor: Actor,
  periodEnd: Date,
  policy: PolicySnapshot,
): Promise<Map<string, StagedAdjustment[]>> {
  const baseItems = await db.pay_line_item.findMany({
    where: {
      kind: "BASE_PAY",
      voided_at: null,
      pay_line: {
        pay_run: { org_id: actor.orgId, status: { in: ["LOCKED", "PAID"] } },
      },
      attendance_day: { work_date: { lte: periodEnd } },
    },
    orderBy: [{ attendance_day: { work_date: "asc" } }, { id: "asc" }],
    select: {
      amount_paise: true,
      attendance_day: { select: DAY_RATE_SELECT },
    },
  });
  if (baseItems.length === 0) {
    return new Map();
  }
  const dayIds: string[] = [];
  for (const item of baseItems) {
    if (item.attendance_day) {
      dayIds.push(item.attendance_day.id);
    }
  }
  const liveAdjustments = await db.pay_line_item.findMany({
    where: {
      kind: "ADJUSTMENT",
      voided_at: null,
      attendance_day_id: { in: dayIds },
    },
    select: { attendance_day_id: true, amount_paise: true },
  });
  const adjustedDays = new Set<string>();
  const alreadyAdjusted = new Map<string, number>();
  for (const row of liveAdjustments) {
    if (!row.attendance_day_id) {
      continue;
    }
    adjustedDays.add(row.attendance_day_id);
    alreadyAdjusted.set(
      row.attendance_day_id,
      (alreadyAdjusted.get(row.attendance_day_id) ?? 0) +
        Number(row.amount_paise),
    );
  }

  const staged = new Map<string, StagedAdjustment[]>();
  for (const item of baseItems) {
    const day = item.attendance_day;
    if (!day || adjustedDays.has(day.id)) {
      continue;
    }
    const delta =
      dayAmount(day, policy) -
      Number(item.amount_paise) -
      (alreadyAdjusted.get(day.id) ?? 0);
    if (delta === 0) {
      continue;
    }
    const adjustment = await findOrCreateAdjustment(db, actor, day, delta);
    const list = staged.get(day.employee_id) ?? [];
    list.push({
      day,
      amountPaise: delta,
      adjustmentId: adjustment.id,
    });
    staged.set(day.employee_id, list);
  }
  return staged;
}

/**
 * T31: an adjustment that only a recalculated or voided draft consumed (its
 * pay items are gone) returns to PENDING so this draft derives the same
 * result again. Rows still referenced by a live item — a draft, locked or
 * paid run — are never touched.
 */
async function resetStaleAdjustments(
  tx: DbClient,
  orgId: string,
): Promise<void> {
  const employees = await tx.user_account.findMany({
    where: { org_id: orgId },
    select: { id: true },
  });
  if (employees.length === 0) {
    return;
  }
  const employeeIds = employees.map((employee) => employee.id);
  const applied = await tx.pay_adjustment.findMany({
    where: { status: "APPLIED", employee_id: { in: employeeIds } },
    select: { id: true },
  });
  if (applied.length === 0) {
    return;
  }
  const live = await tx.pay_line_item.findMany({
    where: { voided_at: null, adjustment_id: { not: null } },
    select: { adjustment_id: true },
  });
  const liveIds = new Set(
    live.map((item) => item.adjustment_id as string),
  );
  const stale = applied
    .filter((row) => !liveIds.has(row.id))
    .map((row) => row.id);
  if (stale.length > 0) {
    await tx.pay_adjustment.updateMany({
      where: { id: { in: stale } },
      data: { status: "PENDING" },
    });
  }
}

/**
 * T31 (OD-04): manual adjustments — PENDING rows without an attendance
 * source that no live pay item consumes — apply to this draft. Positives
 * apply in full first; negatives then absorb only what the run can pay, so
 * the gross never drops below zero (the line floors at 0); a remainder that
 * cannot be absorbed carries forward as its own PENDING row (T31-04). A
 * fully unabsorbable row stays PENDING and carries as-is.
 */
async function applyManualAdjustments(
  tx: DbClient,
  actor: Actor,
  employeeId: string,
  stagedIds: readonly string[],
  capacityBefore: number,
): Promise<{
  readonly items: Array<{
    readonly adjustmentId: string;
    readonly amountPaise: number;
    readonly description: string;
  }>;
  readonly grossDelta: number;
}> {
  const live = await tx.pay_line_item.findMany({
    where: {
      voided_at: null,
      adjustment_id: { not: null },
      pay_line: { employee_id: employeeId },
    },
    select: { adjustment_id: true },
  });
  const usedIds = new Set<string>(
    live.map((item) => item.adjustment_id as string),
  );
  for (const id of stagedIds) {
    usedIds.add(id);
  }
  const rows = await tx.pay_adjustment.findMany({
    where: {
      employee_id: employeeId,
      source_change_id: null,
      status: "PENDING",
      ...(usedIds.size > 0 ? { id: { notIn: [...usedIds] } } : {}),
    },
    orderBy: { id: "asc" },
  });
  const items: Array<{
    adjustmentId: string;
    amountPaise: number;
    description: string;
  }> = [];
  const consumedIds: string[] = [];
  let capacity = capacityBefore;
  let grossDelta = 0;
  for (const row of rows) {
    if (row.amount_paise <= BigInt(0)) {
      continue;
    }
    const amount = Number(row.amount_paise);
    capacity += amount;
    grossDelta += amount;
    items.push({
      adjustmentId: row.id,
      amountPaise: amount,
      description: row.reason,
    });
    consumedIds.push(row.id);
  }
  for (const row of rows) {
    if (row.amount_paise >= BigInt(0) || capacity <= 0) {
      continue;
    }
    const amount = Number(row.amount_paise);
    const absorbed = Math.min(-amount, capacity);
    capacity -= absorbed;
    grossDelta -= absorbed;
    items.push({
      adjustmentId: row.id,
      amountPaise: -absorbed,
      description: row.reason,
    });
    consumedIds.push(row.id);
    if (absorbed < -amount) {
      await ensureCarryForward(
        tx,
        actor,
        employeeId,
        row.reason,
        amount + absorbed,
        usedIds,
      );
    }
  }
  if (consumedIds.length > 0) {
    await tx.pay_adjustment.updateMany({
      where: { id: { in: consumedIds } },
      data: { status: "APPLIED" },
    });
  }
  return { items, grossDelta };
}

/**
 * The unabsorbed remainder of a partially applied negative adjustment
 * becomes its own PENDING row. Recalculating the draft finds the existing
 * unapplied carry-forward row and reuses it instead of stacking a second one.
 */
async function ensureCarryForward(
  tx: DbClient,
  actor: Actor,
  employeeId: string,
  parentReason: string,
  remainder: number,
  usedIds: ReadonlySet<string>,
): Promise<void> {
  const reason = `Carried forward: ${parentReason}`;
  const existing = await tx.pay_adjustment.findFirst({
    where: {
      employee_id: employeeId,
      source_change_id: null,
      status: "PENDING",
      amount_paise: BigInt(remainder),
      reason,
      ...(usedIds.size > 0 ? { id: { notIn: [...usedIds] } } : {}),
    },
    orderBy: { id: "asc" },
    select: { id: true },
  });
  if (existing) {
    return;
  }
  await tx.pay_adjustment.create({
    data: {
      employee_id: employeeId,
      source_change_id: null,
      amount_paise: BigInt(remainder),
      reason,
      status: "PENDING",
      created_by: actor.id,
    },
  });
}

// ---------------------------------------------------------------------------
// Read models
// ---------------------------------------------------------------------------

async function namesFor(
  db: AnyDb,
  employeeIds: readonly string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(employeeIds)];
  if (unique.length === 0) {
    return new Map();
  }
  const employees = await db.user_account.findMany({
    where: { id: { in: unique } },
    select: { id: true, full_name: true },
  });
  return new Map(employees.map((employee) => [employee.id, employee.full_name]));
}

async function toLineDto(
  db: AnyDb,
  row: PayLineRow,
  policy: PolicySnapshot,
  names: ReadonlyMap<string, string>,
): Promise<PayLineDto> {
  const items = await db.pay_line_item.findMany({
    where: { pay_line_id: row.id, voided_at: null },
    select: {
      id: true,
      kind: true,
      amount_paise: true,
      description: true,
      attendance_day: { select: { work_date: true, status: true } },
    },
  });
  const itemDtos: Array<{ readonly item: PayItemDto; readonly sortKey: string }> =
    [];
  let payableDays = 0;
  for (const item of items) {
    const workDate = item.attendance_day
      ? formatDate(item.attendance_day.work_date)
      : "";
    if (item.kind === "BASE_PAY" && item.attendance_day) {
      payableDays += fractionValue(
        policy.payDayFractions,
        item.attendance_day.status,
      );
    }
    itemDtos.push({
      item: {
        kind: item.kind,
        description: item.description,
        ...(workDate ? { workDate } : {}),
        amountPaise: Number(item.amount_paise),
      },
      sortKey: `${workDate}|${item.kind}|${item.id}`,
    });
  }
  itemDtos.sort((a, b) => compareStrings(a.sortKey, b.sortKey));
  return {
    id: row.id,
    employeeId: row.employee_id,
    name: names.get(row.employee_id) ?? "",
    payableDays,
    grossPaise: Number(row.gross_paise),
    netPaise: Number(row.net_paise),
    status: row.status,
    ...(row.paid_at ? { paidAt: row.paid_at.toISOString() } : {}),
    ...(row.bank_last4 ? { bankLast4: row.bank_last4 } : {}),
    ...(row.payslip_file_id ? { payslipFileId: row.payslip_file_id } : {}),
    items: itemDtos.map((entry) => entry.item),
    version: row.version,
  };
}

async function toRunDto(db: AnyDb, run: PayRunRow): Promise<PayRunDto> {
  const { policyVersion, policy } = snapshotFromStored(run.policy_snapshot);
  const lineRows = await db.pay_line.findMany({
    where: { pay_run_id: run.id },
    orderBy: { employee_id: "asc" },
  });
  const names = await namesFor(
    db,
    lineRows.map((line) => line.employee_id),
  );
  const lines = await Promise.all(
    lineRows.map((line) => toLineDto(db, line, policy, names)),
  );
  const unmarkedDays = await countUnmarkedDays(
    db,
    run.org_id,
    formatDate(run.period_start),
    formatDate(run.period_end),
  );
  return {
    id: run.id,
    periodStart: formatDate(run.period_start),
    periodEnd: formatDate(run.period_end),
    status: run.status,
    lines,
    policyVersion,
    unmarkedDays,
    version: run.version,
  };
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

export async function draftPayRun(
  tx: DbClient,
  actor: Actor,
  input: DraftPayRunReq,
  context: { readonly requestId: string },
): Promise<PayRunDto> {
  requireCapability(actor, "admin.org");
  const { periodStart, periodEnd } = input;
  await tx.$queryRaw`
    SELECT pg_advisory_xact_lock(
      hashtextextended(${`${actor.orgId}:${periodStart}:${periodEnd}`}, 0)
    ) IS NULL AS locked
  `;
  // T32: one lock order everywhere — period first, recovery second — so two
  // drafts of different periods serialise only on the outstanding read.
  await acquireRecoveryLock(tx, actor.orgId);
  const start = dateOnly(periodStart);
  const end = dateOnly(periodEnd);
  const overlap = await tx.pay_run.findFirst({
    where: {
      org_id: actor.orgId,
      status: { not: "VOID" },
      period_start: { lte: end },
      period_end: { gte: start },
    },
  });

  let run: PayRunRow;
  let policy: PolicySnapshot;
  let capPercent: number;
  if (overlap) {
    const samePeriod =
      formatDate(overlap.period_start) === periodStart &&
      formatDate(overlap.period_end) === periodEnd;
    if (!samePeriod) {
      throw new DomainError(
        "CONFLICT",
        "Another pay run already covers part of this period.",
      );
    }
    if (overlap.status !== "DRAFT") {
      throw new DomainError(
        "CONFLICT",
        "This period is not a draft and cannot be recalculated.",
      );
    }
    // Recalculation replaces the draft's items instead of appending to them.
    await tx.pay_line_item.deleteMany({
      where: { pay_line: { pay_run_id: overlap.id } },
    });
    await tx.pay_line.deleteMany({ where: { pay_run_id: overlap.id } });
    run = await tx.pay_run.update({
      where: { id: overlap.id },
      data: { version: { increment: 1 } },
    });
    policy = snapshotFromStored(overlap.policy_snapshot).policy;
    const effective = await resolveEffectivePolicy(tx, actor.orgId, {
      onDate: periodStart,
    });
    capPercent = resolveAdvanceRecoveryCapPercent(effective.rules);
  } else {
    const snapshot = await resolveRunSnapshot(tx, actor.orgId, periodStart);
    policy = snapshot.policy;
    capPercent = snapshot.capPercent;
    run = await tx.pay_run.create({
      data: {
        org_id: actor.orgId,
        period_start: start,
        period_end: end,
        status: "DRAFT",
        policy_snapshot: snapshot.stored as Prisma.InputJsonValue,
        version: 1,
      },
    });
  }

  const claimed = await claimDays(tx, actor.orgId, end);
  await resetStaleAdjustments(tx, actor.orgId);
  const adjustments = await stageAdjustments(tx, actor, end, policy);

  const daysByEmployee = new Map<string, DayRates[]>();
  for (const day of claimed) {
    const list = daysByEmployee.get(day.employee_id) ?? [];
    list.push(day);
    daysByEmployee.set(day.employee_id, list);
  }
  const employeeIds = [
    ...new Set([...daysByEmployee.keys(), ...adjustments.keys()]),
  ].sort(compareStrings);

  for (const employeeId of employeeIds) {
    const days = daysByEmployee.get(employeeId) ?? [];
    const staged = adjustments.get(employeeId) ?? [];
    const itemRows: Array<{
      kind: string;
      attendance_day_id: string | null;
      adjustment_id?: string;
      recovery_id?: string;
      amount_paise: number;
      description: string;
    }> = [];
    let gross = 0;
    for (const day of days) {
      const amount = dayAmount(day, policy);
      gross += amount;
      itemRows.push({
        kind: "BASE_PAY",
        attendance_day_id: day.id,
        amount_paise: amount,
        description: "Base pay",
      });
    }
    for (const adjustment of staged) {
      gross += adjustment.amountPaise;
      itemRows.push({
        kind: "ADJUSTMENT",
        attendance_day_id: adjustment.day.id,
        adjustment_id: adjustment.adjustmentId,
        amount_paise: adjustment.amountPaise,
        description: "Attendance adjustment",
      });
    }
    // T31: manual adjustments apply here, after the run's own pay is known.
    const manual = await applyManualAdjustments(
      tx,
      actor,
      employeeId,
      staged.map((entry) => entry.adjustmentId),
      gross,
    );
    gross += manual.grossDelta;
    for (const entry of manual.items) {
      itemRows.push({
        kind: "ADJUSTMENT",
        attendance_day_id: null,
        adjustment_id: entry.adjustmentId,
        amount_paise: entry.amountPaise,
        description: entry.description,
      });
    }
    // T32: gross first, then advance recovery under the R-06 cap and
    // expense recovery out of the remainder, so net never goes negative.
    const recoveries = await computeLineRecoveries(tx, {
      orgId: actor.orgId,
      employeeId,
      grossPaise: gross,
      periodEnd: end,
      capPercent,
      payRunId: run.id,
      lockRows: true,
    });
    for (const item of recoveries.items) {
      itemRows.push({
        kind: item.kind,
        attendance_day_id: null,
        ...(item.recoveryId ? { recovery_id: item.recoveryId } : {}),
        amount_paise: item.amountPaise,
        description: item.description,
      });
    }
    const line = await tx.pay_line.create({
      data: {
        pay_run_id: run.id,
        employee_id: employeeId,
        gross_paise: BigInt(gross),
        net_paise: BigInt(recoveries.netPaise),
        status: "PENDING",
        version: 1,
      },
    });
    for (const item of itemRows) {
      await tx.pay_line_item.create({
        data: {
          pay_line_id: line.id,
          kind: item.kind,
          attendance_day_id: item.attendance_day_id,
          ...(item.adjustment_id ? { adjustment_id: item.adjustment_id } : {}),
          ...(item.recovery_id ? { recovery_id: item.recovery_id } : {}),
          amount_paise: BigInt(item.amount_paise),
          description: item.description,
        },
      });
    }
    // PAY-05: the payslip renders from this snapshot, frozen once the run
    // locks (guard_pay_line forbids rewriting it afterwards).
    const lineDto = await toLineDto(tx, line, policy, await namesFor(tx, [employeeId]));
    const { policyVersion } = snapshotFromStored(run.policy_snapshot);
    await tx.pay_line.update({
      where: { id: line.id },
      data: {
        payslip_snapshot: {
          periodStart,
          periodEnd,
          policyVersion,
          employeeId,
          name: lineDto.name,
          payableDays: lineDto.payableDays,
          grossPaise: lineDto.grossPaise,
          netPaise: lineDto.netPaise,
          items: lineDto.items,
        } as Prisma.InputJsonValue,
      },
    });
  }

  const dto = await toRunDto(tx, run);
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "payroll.draft",
    entityType: "pay_run",
    entityId: run.id,
    result: "ALLOW",
    metadata: {
      periodStart,
      periodEnd,
      lines: dto.lines.length,
      unmarkedDays: dto.unmarkedDays,
      recalculated: overlap !== null,
    },
    requestId: context.requestId,
  });
  return dto;
}

export async function getPayRun(
  db: AnyDb,
  actor: Actor,
  runId: string,
): Promise<PayRunDto> {
  requireCapability(actor, "payroll.view");
  const run = await db.pay_run.findFirst({
    where: { id: runId, org_id: actor.orgId },
  });
  if (!run) {
    throw new DomainError("NOT_FOUND", "Pay run was not found.");
  }
  return toRunDto(db, run);
}

export async function listPayRuns(
  db: AnyDb,
  actor: Actor,
  query: PayRunsQuery,
): Promise<PayrollPage<PayRunDto>> {
  requireCapability(actor, "payroll.view");
  const runs = await db.pay_run.findMany({
    where: { org_id: actor.orgId },
    orderBy: [{ period_start: "desc" }, { id: "desc" }],
  });
  const cursor = query.cursor ? decodeRunCursor(query.cursor) : null;
  const limit = query.limit ?? DEFAULT_LIMIT;
  const after = cursor
    ? runs.filter((run) => {
        const start = formatDate(run.period_start);
        return (
          start < cursor.t || (start === cursor.t && run.id < cursor.i)
        );
      })
    : runs;
  const page = after.slice(0, limit);
  const hasMore = after.length > limit;
  const last = page[page.length - 1];
  const data = await Promise.all(page.map((run) => toRunDto(db, run)));
  return {
    data,
    meta: {
      hasMore,
      ...(hasMore && last
        ? {
            nextCursor: encodeRunCursor({
              t: formatDate(last.period_start),
              i: last.id,
            }),
          }
        : {}),
    },
  };
}

export async function lockPayRun(
  tx: DbClient,
  actor: Actor,
  runId: string,
  input: LockPayRunReq,
  context: PayrollMutationContext,
): Promise<PayRunDto> {
  const run = await tx.pay_run.findFirst({
    where: { id: runId, org_id: actor.orgId },
  });
  if (!run) {
    throw new DomainError("NOT_FOUND", "Pay run was not found.");
  }
  requireCapability(actor, "payroll.mark_paid");
  if (!context.stepUpGrant) {
    await writeAuditLog(context.rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "payroll.lock",
      entityType: "pay_run",
      entityId: runId,
      result: "DENY",
      metadata: { reason: "step_up_required" },
      requestId: context.requestId,
    });
    throw new DomainError(
      "STEP_UP_REQUIRED",
      "A valid X-Step-Up-Grant header is required.",
    );
  }
  if (run.status !== "DRAFT") {
    throw new DomainError("CONFLICT", "Only a draft pay run can be locked.");
  }
  if (run.version !== input.version) {
    throw new DomainError(
      "VERSION_CONFLICT",
      "Pay run was modified by another request.",
      { details: { current: await toRunDto(tx, run) } },
    );
  }
  const unmarkedDays = await countUnmarkedDays(
    tx,
    actor.orgId,
    formatDate(run.period_start),
    formatDate(run.period_end),
  );
  if (unmarkedDays > 0 && !input.acknowledgeUnmarked) {
    throw new DomainError(
      "BUSINESS_RULE",
      "Expected days are unmarked and were not acknowledged.",
      { details: { code: "UNMARKED_DAYS", unmarkedDays } },
    );
  }
  if (!context.sessionId) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  await consumeStepUpGrant(tx, {
    sessionId: context.sessionId,
    grant: context.stepUpGrant,
    action: "lockPayRun",
    resourceId: runId,
    orgId: actor.orgId,
    actorId: actor.id,
    requestId: context.requestId,
    onDeny: async (reason) => {
      await writeAuditLog(context.rootPrisma, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "payroll.lock",
        entityType: "pay_run",
        entityId: runId,
        result: "DENY",
        metadata: { reason },
        requestId: context.requestId,
      });
    },
  });
  const updated = await tx.pay_run.updateMany({
    where: { id: runId, version: run.version, status: "DRAFT" },
    data: {
      status: "LOCKED",
      version: { increment: 1 },
      locked_at: new Date(),
      locked_by: actor.id,
    },
  });
  if (updated.count !== 1) {
    const current = await tx.pay_run.findFirstOrThrow({
      where: { id: runId },
    });
    throw new DomainError(
      "VERSION_CONFLICT",
      "Pay run was modified by another request.",
      { details: { current: await toRunDto(tx, current) } },
    );
  }
  const locked = await tx.pay_run.findFirstOrThrow({ where: { id: runId } });
  // T32: the run's staged claims become ledger rows exactly once, and its
  // draft items stop counting as pending claims because the run is locked.
  await settleRunRecoveries(tx, {
    orgId: actor.orgId,
    runId,
    actorId: actor.id,
    requestId: context.requestId,
  });
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "payroll.lock",
    entityType: "pay_run",
    entityId: runId,
    result: "ALLOW",
    metadata: {
      unmarkedDays,
      acknowledgedUnmarked: input.acknowledgeUnmarked,
      version: locked.version,
    },
    requestId: context.requestId,
  });
  return toRunDto(tx, locked);
}

export async function voidPayRun(
  tx: DbClient,
  actor: Actor,
  runId: string,
  input: VoidPayRunReq,
  context: PayrollMutationContext,
): Promise<PayRunDto> {
  const run = await tx.pay_run.findFirst({
    where: { id: runId, org_id: actor.orgId },
  });
  if (!run) {
    throw new DomainError("NOT_FOUND", "Pay run was not found.");
  }
  requireCapability(actor, "payroll.mark_paid");
  if (!context.stepUpGrant) {
    await writeAuditLog(context.rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "payroll.void",
      entityType: "pay_run",
      entityId: runId,
      result: "DENY",
      metadata: { reason: "step_up_required" },
      requestId: context.requestId,
    });
    throw new DomainError(
      "STEP_UP_REQUIRED",
      "A valid X-Step-Up-Grant header is required.",
    );
  }
  if (run.version !== input.version) {
    throw new DomainError(
      "VERSION_CONFLICT",
      "Pay run was modified by another request.",
      { details: { current: await toRunDto(tx, run) } },
    );
  }
  if (run.status !== "DRAFT" && run.status !== "LOCKED") {
    throw new DomainError("CONFLICT", "This pay run cannot be voided.");
  }
  const paidLine = await tx.pay_line.findFirst({
    where: { pay_run_id: runId, status: "PAID" },
    select: { id: true },
  });
  if (paidLine) {
    throw new DomainError(
      "CONFLICT",
      "A pay run with paid lines cannot be voided.",
    );
  }
  if (!context.sessionId) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  await consumeStepUpGrant(tx, {
    sessionId: context.sessionId,
    grant: context.stepUpGrant,
    action: "voidPayRun",
    resourceId: runId,
    orgId: actor.orgId,
    actorId: actor.id,
    requestId: context.requestId,
    onDeny: async (reason) => {
      await writeAuditLog(context.rootPrisma, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "payroll.void",
        entityType: "pay_run",
        entityId: runId,
        result: "DENY",
        metadata: { reason },
        requestId: context.requestId,
      });
    },
  });
  const now = new Date();
  await tx.pay_run.update({ where: { id: runId }, data: { status: "VOID" } });
  await tx.pay_line.updateMany({
    where: { pay_run_id: runId },
    data: { status: "VOID" },
  });
  await tx.pay_line_item.updateMany({
    where: { pay_line: { pay_run_id: runId }, voided_at: null },
    data: { voided_at: now },
  });
  // T32: a voided run collected nothing, so its RECOVERY ledger rows get
  // compensating REVERSAL rows instead of staying as lost balances.
  await reverseRunRecoveryLedger(tx, {
    orgId: actor.orgId,
    runId,
    actorId: actor.id,
  });
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "payroll.void",
    entityType: "pay_run",
    entityId: runId,
    result: "ALLOW",
    metadata: { reason: input.reason, version: run.version },
    requestId: context.requestId,
  });
  const voided = await tx.pay_run.findFirstOrThrow({ where: { id: runId } });
  return toRunDto(tx, voided);
}

// ---------------------------------------------------------------------------
// Pay, reverse, adjust, payslips (T31)
// ---------------------------------------------------------------------------

type AdjustmentRow = {
  readonly id: string;
  readonly employee_id: string;
  readonly amount_paise: bigint;
  readonly reason: string;
  readonly source_change_id: string | null;
  readonly status: string;
};

function toAdjustmentDto(row: AdjustmentRow): AdjustmentDto {
  return {
    id: row.id,
    employeeId: row.employee_id,
    amountPaise: Number(row.amount_paise),
    reason: row.reason,
    ...(row.source_change_id ? { sourceChangeId: row.source_change_id } : {}),
    status: row.status,
  };
}

/**
 * PAY-02: money out for one line of a LOCKED run. Double payment is refused
 * with CONFLICT, the step-up grant is consumed only after every check
 * passes, and paying the last pending line closes the run as PAID. Payslip
 * PDF generation is queued through the outbox.
 */
export async function payLine(
  tx: DbClient,
  actor: Actor,
  lineId: string,
  input: PayLineReq,
  context: PayrollMutationContext,
): Promise<PayLineDto> {
  requireCapability(actor, "payroll.mark_paid");
  const line = await tx.pay_line.findFirst({
    where: { id: lineId, pay_run: { org_id: actor.orgId } },
    include: { pay_run: true },
  });
  if (!line) {
    throw new DomainError("NOT_FOUND", "Pay line was not found.");
  }
  if (!context.stepUpGrant) {
    await writeAuditLog(context.rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "payroll.mark_paid",
      entityType: "pay_line",
      entityId: lineId,
      result: "DENY",
      metadata: { reason: "step_up_required" },
      requestId: context.requestId,
    });
    throw new DomainError(
      "STEP_UP_REQUIRED",
      "A valid X-Step-Up-Grant header is required.",
    );
  }
  if (line.status !== "PENDING") {
    throw new DomainError(
      "CONFLICT",
      "Only a pending pay line can be marked paid.",
    );
  }
  if (line.version !== input.version) {
    throw new DomainError(
      "VERSION_CONFLICT",
      "Pay line was modified by another request.",
      { details: { current: { version: line.version, status: line.status } } },
    );
  }
  if (line.pay_run.status !== "LOCKED") {
    throw new DomainError(
      "CONFLICT",
      "Only a locked pay run can pay its lines.",
    );
  }
  if (!context.sessionId) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  await consumeStepUpGrant(tx, {
    sessionId: context.sessionId,
    grant: context.stepUpGrant,
    action: "payLine",
    resourceId: lineId,
    orgId: actor.orgId,
    actorId: actor.id,
    requestId: context.requestId,
    onDeny: async (reason) => {
      await writeAuditLog(context.rootPrisma, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "payroll.mark_paid",
        entityType: "pay_line",
        entityId: lineId,
        result: "DENY",
        metadata: { reason },
        requestId: context.requestId,
      });
    },
  });
  const employee = await tx.user_account.findFirst({
    where: { id: line.employee_id, org_id: actor.orgId },
    select: { bank_last4: true },
  });
  const updated = await tx.pay_line.updateMany({
    where: { id: lineId, status: "PENDING", version: line.version },
    data: {
      status: "PAID",
      paid_at: dateOnly(input.paidOn),
      paid_by: actor.id,
      payment_reference: input.reference,
      bank_last4: employee?.bank_last4 ?? null,
      version: { increment: 1 },
    },
  });
  if (updated.count !== 1) {
    throw new DomainError(
      "CONFLICT",
      "This pay line has already been paid.",
    );
  }
  // The line's adjustments — staged or manual — are now consumed (T30
  // handed this to T31); rows stay PENDING while their run is only drafted.
  const consumed = await tx.pay_line_item.findMany({
    where: { pay_line_id: lineId, voided_at: null, adjustment_id: { not: null } },
    select: { adjustment_id: true },
  });
  const consumedIds = consumed
    .map((item) => item.adjustment_id)
    .filter((id): id is string => id !== null);
  if (consumedIds.length > 0) {
    await tx.pay_adjustment.updateMany({
      where: { id: { in: consumedIds }, status: "PENDING" },
      data: { status: "APPLIED" },
    });
  }
  const pendingLines = await tx.pay_line.count({
    where: { pay_run_id: line.pay_run_id, status: "PENDING" },
  });
  if (pendingLines === 0) {
    await tx.pay_run.updateMany({
      where: { id: line.pay_run_id, status: "LOCKED" },
      data: { status: "PAID", version: { increment: 1 } },
    });
  }
  await enqueueOutboxEvent(tx, {
    orgId: actor.orgId,
    eventType: "payroll.payslip",
    aggregateId: lineId,
    payload: { lineId },
  });
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "payroll.mark_paid",
    entityType: "pay_line",
    entityId: lineId,
    result: "ALLOW",
    metadata: {
      paidOn: input.paidOn,
      reference: input.reference,
      version: line.version + 1,
    },
    requestId: context.requestId,
  });
  const paid = await tx.pay_line.findFirstOrThrow({ where: { id: lineId } });
  const { policy } = snapshotFromStored(line.pay_run.policy_snapshot);
  const names = await namesFor(tx, [paid.employee_id]);
  return toLineDto(tx, paid, policy, names);
}

/**
 * LLD 287: reversal never overwrites paid history — it appends a new
 * `pay_adjustment` clawing back the net pay, which the next draft applies
 * (integration LLD: "reversal creates an adjustment"). Reversing the same
 * line twice is refused with CONFLICT.
 */
export async function reversePayLine(
  tx: DbClient,
  actor: Actor,
  lineId: string,
  input: ReversePayLineReq,
  context: PayrollMutationContext,
): Promise<PayLineDto> {
  requireCapability(actor, "payroll.mark_paid");
  const line = await tx.pay_line.findFirst({
    where: { id: lineId, pay_run: { org_id: actor.orgId } },
    include: { pay_run: true },
  });
  if (!line) {
    throw new DomainError("NOT_FOUND", "Pay line was not found.");
  }
  if (!context.stepUpGrant) {
    await writeAuditLog(context.rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "payroll.reverse",
      entityType: "pay_line",
      entityId: lineId,
      result: "DENY",
      metadata: { reason: "step_up_required" },
      requestId: context.requestId,
    });
    throw new DomainError(
      "STEP_UP_REQUIRED",
      "A valid X-Step-Up-Grant header is required.",
    );
  }
  if (line.status !== "PAID") {
    throw new DomainError(
      "CONFLICT",
      "Only a paid pay line can be reversed.",
    );
  }
  if (line.version !== input.version) {
    throw new DomainError(
      "VERSION_CONFLICT",
      "Pay line was modified by another request.",
      { details: { current: { version: line.version, status: line.status } } },
    );
  }
  const prior = await tx.security_audit_log.findFirst({
    where: {
      action: "payroll.reverse",
      entity_type: "pay_line",
      entity_id: lineId,
      result: "ALLOW",
    },
    select: { id: true },
  });
  if (prior) {
    throw new DomainError(
      "CONFLICT",
      "This pay line has already been reversed.",
    );
  }
  if (!context.sessionId) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  await consumeStepUpGrant(tx, {
    sessionId: context.sessionId,
    grant: context.stepUpGrant,
    action: "reversePayLine",
    resourceId: lineId,
    orgId: actor.orgId,
    actorId: actor.id,
    requestId: context.requestId,
    onDeny: async (reason) => {
      await writeAuditLog(context.rootPrisma, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "payroll.reverse",
        entityType: "pay_line",
        entityId: lineId,
        result: "DENY",
        metadata: { reason },
        requestId: context.requestId,
      });
    },
  });
  const adjustment = await tx.pay_adjustment.create({
    data: {
      employee_id: line.employee_id,
      source_change_id: null,
      amount_paise: -line.net_paise,
      reason: input.reason,
      status: "PENDING",
      created_by: actor.id,
    },
  });
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "payroll.reverse",
    entityType: "pay_line",
    entityId: lineId,
    result: "ALLOW",
    metadata: {
      reason: input.reason,
      adjustmentId: adjustment.id,
      version: line.version,
    },
    requestId: context.requestId,
  });
  const names = await namesFor(tx, [line.employee_id]);
  return toLineDto(
    tx,
    line,
    snapshotFromStored(line.pay_run.policy_snapshot).policy,
    names,
  );
}

/** PAY-02: a manual PENDING adjustment, applied by the next draft run. */
export async function createAdjustment(
  tx: DbClient,
  actor: Actor,
  input: AdjustmentReq,
  context: PayrollMutationContext,
): Promise<AdjustmentDto> {
  requireCapability(actor, "payroll.mark_paid");
  if (!context.stepUpGrant) {
    await writeAuditLog(context.rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "payroll.adjust",
      entityType: "pay_adjustment",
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
  const employee = await tx.user_account.findFirst({
    where: { id: input.employeeId, org_id: actor.orgId },
    select: { id: true },
  });
  if (!employee) {
    throw new DomainError("NOT_FOUND", "Employee was not found.");
  }
  if (input.sourceChangeId) {
    const change = await tx.attendance_change.findUnique({
      where: { id: input.sourceChangeId },
      select: { id: true },
    });
    if (!change) {
      throw new DomainError(
        "NOT_FOUND",
        "Attendance change was not found.",
      );
    }
  }
  if (!context.sessionId) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  await consumeStepUpGrant(tx, {
    sessionId: context.sessionId,
    grant: context.stepUpGrant,
    action: "createAdjustment",
    resourceId: input.employeeId,
    orgId: actor.orgId,
    actorId: actor.id,
    requestId: context.requestId,
    onDeny: async (reason) => {
      await writeAuditLog(context.rootPrisma, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "payroll.adjust",
        entityType: "pay_adjustment",
        entityId: null,
        result: "DENY",
        metadata: { reason, employeeId: input.employeeId },
        requestId: context.requestId,
      });
    },
  });
  const created = await tx.pay_adjustment.create({
    data: {
      employee_id: input.employeeId,
      source_change_id: input.sourceChangeId ?? null,
      amount_paise: BigInt(input.amountPaise),
      reason: input.reason,
      status: "PENDING",
      created_by: actor.id,
    },
  });
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "payroll.adjust",
    entityType: "pay_adjustment",
    entityId: created.id,
    result: "ALLOW",
    metadata: {
      employeeId: input.employeeId,
      amountPaise: input.amountPaise,
      reason: input.reason,
    },
    requestId: context.requestId,
  });
  return toAdjustmentDto(created);
}

/** Adjustments of this organisation's employees, oldest first. */
export async function listAdjustments(
  db: AnyDb,
  actor: Actor,
  query: AdjustmentsQuery,
): Promise<PayrollPage<AdjustmentDto>> {
  requireCapability(actor, "payroll.view");
  const employees = await db.user_account.findMany({
    where: { org_id: actor.orgId },
    select: { id: true },
  });
  const rows =
    employees.length === 0
      ? []
      : await db.pay_adjustment.findMany({
          where: { employee_id: { in: employees.map((entry) => entry.id) } },
          orderBy: { id: "asc" },
        });
  const cursor = query.cursor ? decodeSummaryCursor(query.cursor) : null;
  const limit = query.limit ?? DEFAULT_LIMIT;
  const after = cursor ? rows.filter((row) => row.id > cursor.i) : rows;
  const page = after.slice(0, limit);
  const hasMore = after.length > limit;
  const last = page[page.length - 1];
  return {
    data: page.map(toAdjustmentDto),
    meta: {
      hasMore,
      ...(hasMore && last
        ? { nextCursor: encodeSummaryCursor({ i: last.id }) }
        : {}),
    },
  };
}

/**
 * PAY-05: the caller's own payslips — only lines of LOCKED or PAID runs are
 * payslips; drafts and other employees' lines do not exist for this API.
 */
export async function listMyPayslips(
  db: AnyDb,
  actor: Actor,
  query: MyPayslipsQuery,
): Promise<PayrollPage<PayLineDto>> {
  requireCapability(actor, "payroll.view");
  const rows = await db.pay_line.findMany({
    where: {
      employee_id: actor.id,
      pay_run: {
        org_id: actor.orgId,
        status: { in: ["LOCKED", "PAID"] },
      },
    },
    orderBy: { id: "asc" },
    include: { pay_run: { select: { policy_snapshot: true } } },
  });
  const cursor = query.cursor ? decodeSummaryCursor(query.cursor) : null;
  const limit = query.limit ?? DEFAULT_LIMIT;
  const after = cursor ? rows.filter((row) => row.id > cursor.i) : rows;
  const page = after.slice(0, limit);
  const hasMore = after.length > limit;
  const last = page[page.length - 1];
  const names = await namesFor(db, [actor.id]);
  const data = await Promise.all(
    page.map((row) =>
      toLineDto(
        db,
        row,
        snapshotFromStored(row.pay_run.policy_snapshot).policy,
        names,
      ),
    ),
  );
  return {
    data,
    meta: {
      hasMore,
      ...(hasMore && last
        ? { nextCursor: encodeSummaryCursor({ i: last.id }) }
        : {}),
    },
  };
}

/** One own payslip; anyone else's id and draft lines answer NOT_FOUND. */
export async function getMyPayslip(
  db: AnyDb,
  actor: Actor,
  lineId: string,
): Promise<PayLineDto> {
  requireCapability(actor, "payroll.view");
  const line = await db.pay_line.findFirst({
    where: {
      id: lineId,
      employee_id: actor.id,
      pay_run: {
        org_id: actor.orgId,
        status: { in: ["LOCKED", "PAID"] },
      },
    },
    include: { pay_run: { select: { policy_snapshot: true } } },
  });
  if (!line) {
    throw new DomainError("NOT_FOUND", "Payslip was not found.");
  }
  const names = await namesFor(db, [actor.id]);
  return toLineDto(
    db,
    line,
    snapshotFromStored(line.pay_run.policy_snapshot).policy,
    names,
  );
}

// ---------------------------------------------------------------------------
// Summary preview and export
// ---------------------------------------------------------------------------

function previewLineId(
  orgId: string,
  month: string,
  employeeId: string,
): string {
  const digest = createHash("sha1")
    .update(`${orgId}:${month}:${employeeId}`, "utf8")
    .digest();
  const bytes = Buffer.from(digest.subarray(0, 16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

async function scopeEmployeeIds(
  db: AnyDb,
  actor: Actor,
  projectId: string | null,
  periodStart: Date,
  periodEnd: Date,
): Promise<string[] | null> {
  if (!projectId && actor.role !== "SUPERVISOR") {
    return null;
  }
  const placements = await db.placement.findMany({
    where: {
      org_id: actor.orgId,
      voided_at: null,
      start_date: { lte: periodEnd },
      OR: [{ end_date: null }, { end_date: { gte: periodStart } }],
      ...(projectId ? { project_id: projectId } : {}),
      // N-10: a supervisor only sees the placements they supervise.
      ...(actor.role === "SUPERVISOR" ? { supervisor_id: actor.id } : {}),
    },
    select: { employee_id: true },
  });
  return [...new Set(placements.map((placement) => placement.employee_id))];
}

/**
 * What the next draft would pay: the same claim rule as `draftPayRun` (every
 * day up to the period end with no live pay item), computed in memory so a
 * preview writes nothing (deterministic preview line id, no rows).
 */
async function previewLineDtos(
  db: AnyDb,
  actor: Actor,
  bounds: IstMonthBounds,
  projectId: string | null,
): Promise<PayLineDto[]> {
  const start = dateOnly(bounds.startDate);
  const end = dateOnly(bounds.endDate);
  const placements = await db.placement.findMany({
    where: {
      org_id: actor.orgId,
      voided_at: null,
      start_date: { lte: end },
      OR: [{ end_date: null }, { end_date: { gte: start } }],
      ...(projectId ? { project_id: projectId } : {}),
      ...(actor.role === "SUPERVISOR" ? { supervisor_id: actor.id } : {}),
    },
    select: { id: true, employee_id: true },
  });
  if (placements.length === 0) {
    return [];
  }
  const days = await claimDays(
    db,
    actor.orgId,
    end,
    placements.map((placement) => placement.id),
  );
  if (days.length === 0) {
    return [];
  }
  const { policy, capPercent } = await resolveRunSnapshot(
    db,
    actor.orgId,
    bounds.startDate,
  );
  const names = await namesFor(
    db,
    days.map((day) => day.employee_id),
  );
  const daysByEmployee = new Map<string, DayRates[]>();
  for (const day of days) {
    const list = daysByEmployee.get(day.employee_id) ?? [];
    list.push(day);
    daysByEmployee.set(day.employee_id, list);
  }
  const lines: PayLineDto[] = [];
  for (const [employeeId, employeeDays] of daysByEmployee) {
    const items: PayItemDto[] = [];
    let gross = 0;
    let payableDays = 0;
    for (const day of employeeDays) {
      const amount = dayAmount(day, policy);
      gross += amount;
      payableDays += fractionValue(policy.payDayFractions, day.status);
      items.push({
        kind: "BASE_PAY",
        description: "Base pay",
        workDate: formatDate(day.work_date),
        amountPaise: amount,
      });
    }
    // T32: the preview shows the recoveries the next draft would stage, and
    // writes nothing — the same read-only computation the draft then persists.
    const recoveries = await computeLineRecoveries(db, {
      orgId: actor.orgId,
      employeeId,
      grossPaise: gross,
      periodEnd: end,
      capPercent,
      lockRows: false,
    });
    for (const item of recoveries.items) {
      items.push({
        kind: item.kind,
        description: item.description,
        amountPaise: item.amountPaise,
      });
    }
    lines.push({
      id: previewLineId(actor.orgId, bounds.month, employeeId),
      employeeId,
      name: names.get(employeeId) ?? "",
      payableDays,
      grossPaise: gross,
      netPaise: recoveries.netPaise,
      status: "PENDING",
      items,
      version: 0,
    });
  }
  lines.sort((a, b) => compareStrings(a.id, b.id));
  return lines;
}

/**
 * Once any non-VOID run overlaps the month the summary reads the stored
 * lines; otherwise it previews what a draft would produce (LLD 3.2).
 */
async function summaryLineDtos(
  db: AnyDb,
  actor: Actor,
  month: string,
  projectId: string | null,
): Promise<PayLineDto[]> {
  requireCapability(actor, "payroll.view");
  const bounds = istMonthBounds(month);
  const start = dateOnly(bounds.startDate);
  const end = dateOnly(bounds.endDate);
  const runs = await db.pay_run.findMany({
    where: {
      org_id: actor.orgId,
      status: { not: "VOID" },
      period_start: { lte: end },
      period_end: { gte: start },
    },
    select: { id: true },
  });
  if (runs.length > 0) {
    const scope = await scopeEmployeeIds(db, actor, projectId, start, end);
    const rows = await db.pay_line.findMany({
      where: {
        pay_run_id: { in: runs.map((run) => run.id) },
        ...(scope ? { employee_id: { in: scope } } : {}),
      },
      include: { pay_run: { select: { policy_snapshot: true } } },
      orderBy: { id: "asc" },
    });
    const names = await namesFor(
      db,
      rows.map((row) => row.employee_id),
    );
    const dtos = await Promise.all(
      rows.map((row) =>
        toLineDto(
          db,
          row,
          snapshotFromStored(row.pay_run.policy_snapshot).policy,
          names,
        ),
      ),
    );
    dtos.sort((a, b) => compareStrings(a.id, b.id));
    return dtos;
  }
  return previewLineDtos(db, actor, bounds, projectId);
}

export async function getPayrollSummary(
  db: AnyDb,
  actor: Actor,
  query: PayrollSummaryQuery,
): Promise<PayrollPage<PayLineDto>> {
  const lines = await summaryLineDtos(
    db,
    actor,
    query.month,
    query.projectId ?? null,
  );
  const cursor = query.cursor ? decodeSummaryCursor(query.cursor) : null;
  const limit = query.limit ?? DEFAULT_LIMIT;
  const after = cursor ? lines.filter((line) => line.id > cursor.i) : lines;
  const page = after.slice(0, limit);
  const hasMore = after.length > limit;
  const last = page[page.length - 1];
  return {
    data: page,
    meta: {
      hasMore,
      ...(hasMore && last
        ? { nextCursor: encodeSummaryCursor({ i: last.id }) }
        : {}),
    },
  };
}

function csvField(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function renderPayrollCsv(lines: readonly PayLineDto[]): string {
  const header = [
    "employeeId",
    "name",
    "payableDays",
    "grossPaise",
    "netPaise",
    "status",
  ];
  const rows = lines.map((line) =>
    [
      line.employeeId,
      line.name,
      line.payableDays,
      line.grossPaise,
      line.netPaise,
      line.status,
    ]
      .map(csvField)
      .join(","),
  );
  return `${[header.join(","), ...rows].join("\r\n")}\r\n`;
}

export async function exportPayroll(
  tx: DbClient,
  actor: Actor,
  input: { readonly month: string; readonly projectId?: string },
  context: { readonly requestId: string },
): Promise<FileRefDto> {
  const lines = await summaryLineDtos(
    tx,
    actor,
    input.month,
    input.projectId ?? null,
  );
  const csv = renderPayrollCsv(lines);
  const bytes = Buffer.from(csv, "utf8");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const fileId = randomUUID();
  const storageKey = `${actor.orgId}/payroll/${fileId}`;

  const storage = getFileStorage();
  await storage.putObject(storageKey, bytes, "text/csv; charset=utf-8");

  await tx.file_object.create({
    data: {
      id: fileId,
      org_id: actor.orgId,
      kind: "DOCUMENT",
      entity_type: "payroll_report",
      storage_key: storageKey,
      file_name: `payroll-${input.month}.csv`,
      content_type: "text/csv; charset=utf-8",
      size_bytes: BigInt(bytes.length),
      sha256,
      status: "READY",
      uploaded_by: actor.id,
    },
  });

  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "payroll.export",
    entityType: "file_object",
    entityId: fileId,
    result: "ALLOW",
    metadata: {
      month: input.month,
      projectId: input.projectId ?? null,
      rowCount: lines.length,
    },
    requestId: context.requestId,
  });

  return { fileId, status: "READY" };
}
