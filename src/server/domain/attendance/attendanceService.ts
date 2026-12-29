import { createHash, randomUUID } from "node:crypto";

import { writeAuditLog } from "../../platform/audit";
import type { Actor } from "../../platform/auth";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError } from "../../platform/errors";
import { getFileStorage } from "../files/storage";
import { requireCapability } from "../identity/capabilities";
import { consumeStepUpGrant } from "../identity/stepUpService";
import { resolveEffectivePolicy } from "../policy/policyService";
import { istMonthBounds } from "../policy/rules";
import {
  decodeAttendanceCursor,
  decodeHistoryCursor,
  decodeReportCursor,
  encodeAttendanceCursor,
  encodeHistoryCursor,
  encodeReportCursor,
  type BatchBody,
  type CorrectReq,
  type DayHistoryQuery,
  type ExportReq,
  type MarkRowInput,
  type MyAttendanceQuery,
  type ReportQuery,
  type RosterQuery,
} from "./attendanceSchemas";

const DEFAULT_LIMIT = 50;

type AnyDb = DbClient | TargetPrismaClient;

export type RosterRowDto = {
  readonly placementId: string;
  readonly employeeId: string;
  readonly name: string;
  readonly dayId?: string;
  readonly status?: string;
  readonly isNightShift: boolean;
  readonly version: number;
  readonly expected: boolean;
};

export type RosterDto = {
  readonly projectId: string;
  readonly date: string;
  readonly locked: boolean;
  readonly rows: readonly RosterRowDto[];
};

export type AcceptedDto = {
  readonly placementId: string;
  readonly dayId: string;
  readonly version: number;
};

export type RejectedDto = {
  readonly placementId: string;
  readonly code: string;
  readonly message: string;
  readonly current?: RosterRowDto;
};

export type BatchResultDto = {
  readonly accepted: readonly AcceptedDto[];
  readonly rejected: readonly RejectedDto[];
};

export type MyAttendanceDayDto = {
  readonly id: string;
  readonly employeeId: string;
  readonly placementId: string;
  readonly workDate: string;
  readonly status: string;
  readonly isNightShift: boolean;
  readonly version: number;
  readonly paid: boolean;
  readonly billed: boolean;
};

export type MyAttendancePage = {
  readonly data: readonly MyAttendanceDayDto[];
  readonly meta: { readonly hasMore: boolean; readonly nextCursor?: string };
};

export type MarkAttendanceOptions = {
  readonly requestId: string;
  readonly sessionId: string | null;
  readonly stepUpGrant?: string | null;
  readonly now?: Date;
};

/**
 * A per-row rejection. Row rejections never abort the batch: each row runs
 * under its own savepoint, so the caller records the rejection and continues.
 */
class RowRejection extends Error {
  readonly code: string;
  readonly current?: RosterRowDto;

  constructor(code: string, message: string, current?: RosterRowDto) {
    super(message);
    this.name = "RowRejection";
    this.code = code;
    this.current = current;
  }
}

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function formatDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function isoWeekday(value: Date): number {
  return value.getUTCDay() || 7;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}

function fractionNumerator(fractions: unknown, status: string): number {
  if (typeof fractions !== "object" || fractions === null || Array.isArray(fractions)) {
    return 0;
  }
  const entry = (fractions as Record<string, unknown>)[status];
  if (typeof entry !== "object" || entry === null) {
    return 0;
  }
  const numerator = (entry as { numerator?: unknown }).numerator;
  return typeof numerator === "number" ? numerator : 0;
}

async function findProjectId(
  db: AnyDb,
  actor: Actor,
  projectId: string,
): Promise<void> {
  const project = await db.project.findFirst({
    where: { id: projectId, org_id: actor.orgId },
    select: { id: true },
  });
  if (!project) {
    throw new DomainError("NOT_FOUND", "Project was not found.");
  }
}

async function findLockedRun(
  db: AnyDb,
  orgId: string,
  workDate: Date,
): Promise<boolean> {
  const locked = await db.pay_run.findFirst({
    where: {
      org_id: orgId,
      status: "LOCKED",
      period_start: { lte: workDate },
      period_end: { gte: workDate },
    },
    select: { id: true },
  });
  return locked !== null;
}

async function findHoliday(
  db: AnyDb,
  orgId: string,
  projectId: string,
  workDate: Date,
): Promise<boolean> {
  const holiday = await db.holiday.findFirst({
    where: {
      org_id: orgId,
      holiday_date: workDate,
      OR: [{ project_id: projectId }, { project_id: null }],
    },
    select: { id: true },
  });
  return holiday !== null;
}

async function employeeNames(
  db: AnyDb,
  employeeIds: readonly string[],
): Promise<Map<string, string>> {
  if (employeeIds.length === 0) {
    return new Map();
  }
  const employees = await db.user_account.findMany({
    where: { id: { in: [...employeeIds] } },
    select: { id: true, full_name: true },
  });
  return new Map(employees.map((employee) => [employee.id, employee.full_name]));
}

export async function getRoster(
  db: AnyDb,
  actor: Actor,
  query: RosterQuery,
): Promise<RosterDto> {
  await findProjectId(db, actor, query.projectId);
  const workDate = dateOnly(query.date);

  const placements = await db.placement.findMany({
    where: {
      org_id: actor.orgId,
      project_id: query.projectId,
      voided_at: null,
      start_date: { lte: workDate },
      OR: [{ end_date: null }, { end_date: { gte: workDate } }],
      // N-10: a supervisor only ever sees placements they supervise.
      ...(actor.role === "SUPERVISOR" ? { supervisor_id: actor.id } : {}),
    },
    orderBy: [{ start_date: "asc" }, { id: "asc" }],
  });

  if (actor.role === "SUPERVISOR" && placements.length === 0) {
    throw new DomainError(
      "FORBIDDEN",
      "You do not have permission to perform this action.",
    );
  }

  const [names, days, holiday, locked] = await Promise.all([
    employeeNames(
      db,
      placements.map((placement) => placement.employee_id),
    ),
    db.attendance_day.findMany({
      where: {
        org_id: actor.orgId,
        placement_id: { in: placements.map((placement) => placement.id) },
        work_date: workDate,
        shift_no: 1,
      },
    }),
    findHoliday(db, actor.orgId, query.projectId, workDate),
    findLockedRun(db, actor.orgId, workDate),
  ]);
  const dayByPlacement = new Map(
    days.map((day) => [day.placement_id, day]),
  );
  const weekday = isoWeekday(workDate);

  const rows: RosterRowDto[] = placements.map((placement) => {
    const day = dayByPlacement.get(placement.id);
    return {
      placementId: placement.id,
      employeeId: placement.employee_id,
      name: names.get(placement.employee_id) ?? "",
      ...(day ? { dayId: day.id, status: day.status } : {}),
      isNightShift: day ? day.is_night_shift : placement.default_night_shift,
      version: day ? day.version : 0,
      expected: !holiday && !placement.weekly_off_days.includes(weekday),
    };
  });

  return {
    projectId: query.projectId,
    date: query.date,
    locked,
    rows,
  };
}

async function loadPlacements(
  tx: DbClient,
  actor: Actor,
  input: BatchBody,
) {
  const placementIds = [...new Set(input.rows.map((row) => row.placementId))];
  return tx.placement.findMany({
    where: {
      org_id: actor.orgId,
      project_id: input.projectId,
      id: { in: placementIds },
      voided_at: null,
    },
  });
}

async function loadJobRoles(tx: DbClient, jobRoleIds: readonly string[]) {
  if (jobRoleIds.length === 0) {
    return [];
  }
  return tx.job_role.findMany({ where: { id: { in: [...jobRoleIds] } } });
}

type PlacementRow = Awaited<ReturnType<typeof loadPlacements>>[number];
type JobRoleRow = Awaited<ReturnType<typeof loadJobRoles>>[number];

type MarkRowContext = {
  readonly actor: Actor;
  readonly input: BatchBody;
  readonly workDate: Date;
  readonly placementById: Map<string, PlacementRow>;
  readonly nameByEmployee: Map<string, string>;
  readonly jobRoleById: Map<string, JobRoleRow>;
  readonly holiday: boolean;
  readonly weekday: number;
  readonly locked: boolean;
  readonly bypassPeriodLock: boolean;
};

function rowRejectionFor(placementId: string, error: unknown): RejectedDto {
  if (error instanceof RowRejection) {
    return {
      placementId,
      code: error.code,
      message: error.message,
      ...(error.current ? { current: error.current } : {}),
    };
  }
  if (isUniqueConstraintError(error)) {
    return {
      placementId,
      code: "CONFLICT",
      message: "Attendance already exists for this employee and date.",
    };
  }
  return {
    placementId,
    code: "INTERNAL_ERROR",
    message: "Row could not be saved.",
  };
}

async function applyMarkRow(
  tx: DbClient,
  row: MarkRowInput,
  context: MarkRowContext,
): Promise<AcceptedDto> {
  const { actor, input, workDate } = context;
  const placement = context.placementById.get(row.placementId);
  if (!placement) {
    throw new RowRejection(
      "NOT_FOUND",
      "Placement was not found for this project.",
    );
  }

  const startDate = formatDate(placement.start_date);
  const endDate = placement.end_date ? formatDate(placement.end_date) : null;
  if (input.date < startDate || (endDate && input.date > endDate)) {
    throw new RowRejection(
      "BUSINESS_RULE",
      "Work date is outside the placement dates.",
    );
  }

  // N-10: a supervisor can only mark placements they supervise.
  if (actor.role === "SUPERVISOR" && placement.supervisor_id !== actor.id) {
    throw new RowRejection(
      "FORBIDDEN",
      "You do not have permission to perform this action.",
    );
  }

  if (context.locked && !context.bypassPeriodLock) {
    throw new RowRejection(
      "PERIOD_LOCKED",
      "The work date is inside a locked pay period.",
    );
  }

  if (row.status === "LEAVE" && row.leaveTypeId) {
    const leaveType = await tx.leave_type.findFirst({
      where: { id: row.leaveTypeId, org_id: actor.orgId },
      select: { id: true },
    });
    if (!leaveType) {
      throw new RowRejection(
        "VALIDATION_FAILED",
        "leaveTypeId is not a known leave type.",
      );
    }
  }

  const existing = await tx.attendance_day.findFirst({
    where: { placement_id: placement.id, work_date: workDate, shift_no: 1 },
  });

  const expected =
    !context.holiday && !placement.weekly_off_days.includes(context.weekday);

  if (existing && existing.version !== row.baseVersion) {
    throw new RowRejection(
      "VERSION_CONFLICT",
      "Attendance was modified by another request.",
      {
        placementId: placement.id,
        employeeId: placement.employee_id,
        name: context.nameByEmployee.get(placement.employee_id) ?? "",
        dayId: existing.id,
        status: existing.status,
        isNightShift: existing.is_night_shift,
        version: existing.version,
        expected,
      },
    );
  }
  if (!existing && row.baseVersion !== 0) {
    throw new RowRejection(
      "VERSION_CONFLICT",
      "Attendance was modified by another request.",
    );
  }

  const jobRole = context.jobRoleById.get(placement.job_role_id);
  const costRate =
    placement.cost_rate_paise ?? jobRole?.cost_rate_paise ?? BigInt(0);
  const billRate =
    placement.bill_rate_paise ?? jobRole?.bill_rate_paise ?? BigInt(0);
  const otherAllowance =
    placement.other_allowance_paise ??
    jobRole?.other_allowance_paise ??
    BigInt(0);
  const nightRate =
    placement.night_allowance_paise ??
    jobRole?.night_allowance_paise ??
    BigInt(0);
  // N-01: the night allowance follows the row's night-shift flag. Rates are
  // snapshotted on the first mark and never repriced on a resave.
  const nightAllowance = row.isNightShift
    ? existing && existing.night_allowance_paise > BigInt(0)
      ? existing.night_allowance_paise
      : nightRate
    : BigInt(0);

  if (!existing) {
    const created = await tx.attendance_day.create({
      data: {
        org_id: actor.orgId,
        employee_id: placement.employee_id,
        placement_id: placement.id,
        work_date: workDate,
        shift_no: 1,
        is_night_shift: row.isNightShift,
        status: row.status,
        leave_type_id: row.leaveTypeId ?? null,
        cost_rate_paise: costRate,
        bill_rate_paise: billRate,
        night_allowance_paise: nightAllowance,
        other_allowance_paise: otherAllowance,
        marked_by_id: actor.id,
        mark_source: input.source,
        version: 1,
      },
      select: { id: true, version: true },
    });
    return { placementId: placement.id, dayId: created.id, version: created.version };
  }

  const updated = await tx.attendance_day.update({
    where: { id: existing.id },
    data: {
      is_night_shift: row.isNightShift,
      status: row.status,
      leave_type_id: row.leaveTypeId ?? null,
      night_allowance_paise: nightAllowance,
      marked_by_id: actor.id,
      mark_source: input.source,
      version: { increment: 1 },
    },
    select: { id: true, version: true },
  });
  return { placementId: placement.id, dayId: updated.id, version: updated.version };
}

export async function markAttendance(
  tx: DbClient,
  actor: Actor,
  input: BatchBody,
  context: MarkAttendanceOptions,
): Promise<BatchResultDto> {
  await findProjectId(tx, actor, input.projectId);
  const workDate = dateOnly(input.date);

  const placements = await loadPlacements(tx, actor, input);

  // N-10: a supervisor with no supervised row in this batch cannot mark here.
  if (actor.role === "SUPERVISOR") {
    const inScope = placements.some(
      (placement) => placement.supervisor_id === actor.id,
    );
    if (!inScope) {
      throw new DomainError(
        "FORBIDDEN",
        "You do not have permission to perform this action.",
      );
    }
  }

  const jobRoleIds = [...new Set(placements.map((p) => p.job_role_id))];
  const jobRoles = await loadJobRoles(tx, jobRoleIds);
  const [nameByEmployee, holiday, locked] = await Promise.all([
    employeeNames(
      tx,
      placements.map((placement) => placement.employee_id),
    ),
    findHoliday(tx, actor.orgId, input.projectId, workDate),
    findLockedRun(tx, actor.orgId, workDate),
  ]);

  // A locked period can only be bypassed by an Admin (or Super Admin) that
  // presents a valid step-up grant bound to this project.
  let bypassPeriodLock = false;
  if (
    locked &&
    (actor.role === "ADMIN" || actor.role === "SUPER_ADMIN") &&
    context.stepUpGrant
  ) {
    if (!context.sessionId) {
      throw new DomainError(
        "UNAUTHENTICATED",
        "Authentication is required.",
      );
    }
    await consumeStepUpGrant(tx, {
      sessionId: context.sessionId,
      grant: context.stepUpGrant,
      action: "markAttendance",
      resourceId: input.projectId,
      orgId: actor.orgId,
      actorId: actor.id,
      requestId: context.requestId,
      now: context.now ?? new Date(),
      onDeny: async (reason) => {
        await writeAuditLog(tx, {
          orgId: actor.orgId,
          actorId: actor.id,
          action: "stepUp.grant.consume",
          entityType: "step_up_grant",
          entityId: null,
          result: "DENY",
          metadata: { reason, stepUpAction: "markAttendance" },
          requestId: context.requestId,
        });
      },
    });
    bypassPeriodLock = true;
  }

  const rowContext: MarkRowContext = {
    actor,
    input,
    workDate,
    placementById: new Map(placements.map((placement) => [placement.id, placement])),
    nameByEmployee,
    jobRoleById: new Map(jobRoles.map((jobRole) => [jobRole.id, jobRole])),
    holiday,
    weekday: isoWeekday(workDate),
    locked,
    bypassPeriodLock,
  };

  const accepted: AcceptedDto[] = [];
  const rejected: RejectedDto[] = [];
  let savepointIndex = 0;

  // LLD 3.4: each row runs under its own savepoint so one bad row never
  // aborts the batch.
  for (const row of input.rows) {
    const savepoint = `attendance_row_${savepointIndex++}`;
    await tx.$executeRawUnsafe(`SAVEPOINT ${savepoint}`);
    try {
      const result = await applyMarkRow(tx, row, rowContext);
      await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${savepoint}`);
      accepted.push(result);
    } catch (error) {
      await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${savepoint}`);
      await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${savepoint}`);
      rejected.push(rowRejectionFor(row.placementId, error));
    }
  }

  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "attendance.mark",
    entityType: "project",
    entityId: input.projectId,
    result: "ALLOW",
    metadata: {
      acceptedCount: accepted.length,
      rejectedCount: rejected.length,
      date: input.date,
      source: input.source,
    },
    requestId: context.requestId,
  });

  return { accepted, rejected };
}

export async function getMyAttendance(
  db: AnyDb,
  actor: Actor,
  query: MyAttendanceQuery,
): Promise<MyAttendancePage> {
  const bounds = istMonthBounds(query.month);
  const limit = query.limit ?? DEFAULT_LIMIT;
  const cursor = query.cursor ? decodeAttendanceCursor(query.cursor) : null;

  const rows = await db.attendance_day.findMany({
    where: {
      org_id: actor.orgId,
      employee_id: actor.id,
      work_date: {
        gte: dateOnly(bounds.startDate),
        lt: dateOnly(bounds.endDateExclusive),
      },
      ...(cursor
        ? {
            OR: [
              { work_date: { gt: dateOnly(cursor.d) } },
              { work_date: dateOnly(cursor.d), id: { gt: cursor.i } },
            ],
          }
        : {}),
    },
    orderBy: [{ work_date: "asc" }, { id: "asc" }],
    take: limit + 1,
    include: { placement: { select: { project_id: true } } },
  });

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;

  const data: MyAttendanceDayDto[] = [];
  for (const row of pageRows) {
    const policy = await resolveEffectivePolicy(db, actor.orgId, {
      projectId: row.placement.project_id,
      onDate: formatDate(row.work_date),
    });
    data.push({
      id: row.id,
      employeeId: row.employee_id,
      placementId: row.placement_id,
      workDate: formatDate(row.work_date),
      status: row.status,
      isNightShift: row.is_night_shift,
      version: row.version,
      paid: fractionNumerator(policy.rules.payDayFractions, row.status) > 0,
      billed: fractionNumerator(policy.rules.billDayFractions, row.status) > 0,
    });
  }

  const last = pageRows[pageRows.length - 1];
  return {
    data,
    meta: {
      hasMore,
      ...(hasMore && last
        ? {
            nextCursor: encodeAttendanceCursor({
              d: formatDate(last.work_date),
              i: last.id,
            }),
          }
        : {}),
    },
  };
}

export type CorrectDayOptions = {
  readonly requestId: string;
  readonly sessionId: string | null;
  readonly stepUpGrant?: string | null;
  readonly now?: Date;
};

export type PayEffect = "NONE" | "NEXT_RUN";
export type BillEffect = "NONE" | "CREDIT_NOTE_DUE" | "ADJUSTMENT_DUE";

export type CorrectDayResult = {
  readonly day: MyAttendanceDayDto;
  readonly payEffect: PayEffect;
  readonly billEffect: BillEffect;
};

export type ChangeDto = {
  readonly actorName: string;
  readonly reason: string;
  readonly oldValues: Record<string, unknown>;
  readonly newValues: Record<string, unknown>;
  readonly createdAt: string;
};

export type DayHistoryPage = {
  readonly data: readonly ChangeDto[];
  readonly meta: { readonly hasMore: boolean; readonly nextCursor?: string };
};

export type ReportRowDto = {
  readonly employeeId: string;
  readonly name: string;
  present: number;
  halfDay: number;
  wfh: number;
  leave: number;
  absent: number;
  holiday: number;
  weeklyOff: number;
  unmarked: number;
};

export type ReportPage = {
  readonly data: readonly ReportRowDto[];
  readonly meta: { readonly hasMore: boolean; readonly nextCursor?: string };
};

export type ExportResult = {
  readonly fileId: string;
  readonly status: "PENDING" | "READY";
};

/**
 * A work date inside a locked pay period. `PERIOD_LOCKED` is carried in
 * `details` because the platform error code set does not include it; the HTTP
 * status is the platform's `BUSINESS_RULE` (422).
 */
function periodLockedError(): DomainError {
  return new DomainError(
    "BUSINESS_RULE",
    "The work date is inside a locked pay period.",
    { details: { code: "PERIOD_LOCKED" } },
  );
}

async function loadDayForActor(
  db: AnyDb,
  actor: Actor,
  dayId: string,
) {
  const day = await db.attendance_day.findFirst({
    where: { id: dayId, org_id: actor.orgId },
    include: {
      placement: {
        select: {
          id: true,
          supervisor_id: true,
          project_id: true,
          job_role_id: true,
          night_allowance_paise: true,
        },
      },
    },
  });
  if (!day) {
    throw new DomainError("NOT_FOUND", "Attendance day was not found.");
  }
  // N-10: a supervisor only ever touches placements they supervise.
  if (actor.role === "SUPERVISOR" && day.placement.supervisor_id !== actor.id) {
    throw new DomainError(
      "FORBIDDEN",
      "You do not have permission to perform this action.",
    );
  }
  return day;
}

type DayForDto = {
  readonly id: string;
  readonly employee_id: string;
  readonly placement_id: string;
  readonly work_date: Date;
  readonly status: string;
  readonly is_night_shift: boolean;
  readonly version: number;
};

async function toDayDto(
  db: AnyDb,
  day: DayForDto,
  orgId: string,
  projectId: string,
): Promise<MyAttendanceDayDto> {
  const policy = await resolveEffectivePolicy(db, orgId, {
    projectId,
    onDate: formatDate(day.work_date),
  });
  return {
    id: day.id,
    employeeId: day.employee_id,
    placementId: day.placement_id,
    workDate: formatDate(day.work_date),
    status: day.status,
    isNightShift: day.is_night_shift,
    version: day.version,
    paid: fractionNumerator(policy.rules.payDayFractions, day.status) > 0,
    billed: fractionNumerator(policy.rules.billDayFractions, day.status) > 0,
  };
}

/**
 * TIME-02 — correct one day. Every correction appends an `attendance_change`
 * row; a locked pay period can only be corrected by an Admin that presents a
 * single-use step-up grant, and the correction then stages the effect for the
 * next pay run instead of rewriting locked pay history (HLD OD-04).
 */
export async function correctDay(
  tx: DbClient,
  actor: Actor,
  dayId: string,
  input: CorrectReq,
  context: CorrectDayOptions,
): Promise<CorrectDayResult> {
  requireCapability(actor, "attendance.correct_pre_lock");

  const day = await loadDayForActor(tx, actor, dayId);
  const locked = await findLockedRun(tx, actor.orgId, day.work_date);

  if (locked) {
    const isAdmin =
      actor.role === "ADMIN" || actor.role === "SUPER_ADMIN";
    if (!isAdmin || !context.stepUpGrant) {
      throw periodLockedError();
    }
    if (!context.sessionId) {
      throw new DomainError(
        "UNAUTHENTICATED",
        "Authentication is required.",
      );
    }
    await consumeStepUpGrant(tx, {
      sessionId: context.sessionId,
      grant: context.stepUpGrant,
      action: "correctDay",
      resourceId: dayId,
      orgId: actor.orgId,
      actorId: actor.id,
      requestId: context.requestId,
      now: context.now ?? new Date(),
      onDeny: async (reason) => {
        await writeAuditLog(tx, {
          orgId: actor.orgId,
          actorId: actor.id,
          action: "stepUp.grant.consume",
          entityType: "step_up_grant",
          entityId: null,
          result: "DENY",
          metadata: { reason, stepUpAction: "correctDay" },
          requestId: context.requestId,
        });
      },
    });
  }

  if (day.version !== input.version) {
    throw new DomainError(
      "VERSION_CONFLICT",
      "Attendance was modified by another request.",
      {
        details: {
          current: await toDayDto(
            tx,
            day,
            actor.orgId,
            day.placement.project_id,
          ),
        },
      },
    );
  }

  // N-01: the night allowance follows the night-shift flag; stored cost and
  // bill rates are never repriced by a correction (LLD TIME-02).
  const jobRole = await tx.job_role.findFirst({
    where: { id: day.placement.job_role_id },
    select: { night_allowance_paise: true },
  });
  const nightRate =
    day.placement.night_allowance_paise ??
    jobRole?.night_allowance_paise ??
    BigInt(0);
  const nightAllowance = input.isNightShift
    ? day.night_allowance_paise > BigInt(0)
      ? day.night_allowance_paise
      : nightRate
    : BigInt(0);

  const updated = await tx.attendance_day.update({
    where: { id: day.id },
    data: {
      status: input.status,
      is_night_shift: input.isNightShift,
      night_allowance_paise: nightAllowance,
      version: { increment: 1 },
    },
  });

  await tx.attendance_change.create({
    data: {
      attendance_day_id: day.id,
      actor_id: actor.id,
      reason: input.reason,
      old_values: {
        status: day.status,
        isNightShift: day.is_night_shift,
        version: day.version,
      },
      new_values: {
        status: updated.status,
        isNightShift: updated.is_night_shift,
        version: updated.version,
      },
    },
  });

  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "attendance.correct",
    entityType: "attendance_day",
    entityId: day.id,
    result: "ALLOW",
    metadata: {
      oldStatus: day.status,
      newStatus: updated.status,
      locked,
      reason: input.reason,
    },
    requestId: context.requestId,
  });

  const project = await tx.project.findFirst({
    where: { id: day.placement.project_id, org_id: actor.orgId },
    select: { kind: true },
  });
  const payEffect: PayEffect = locked ? "NEXT_RUN" : "NONE";
  // N-04: an internal project is never invoiced, so it never needs a billing
  // correction; a billed difference on a client project is due as an
  // adjustment or credit note on the next invoice (HLD OD-04).
  const billEffect: BillEffect =
    locked && project && project.kind !== "INTERNAL"
      ? "ADJUSTMENT_DUE"
      : "NONE";

  return {
    day: await toDayDto(tx, updated, actor.orgId, day.placement.project_id),
    payEffect,
    billEffect,
  };
}

export async function getDayHistory(
  db: AnyDb,
  actor: Actor,
  dayId: string,
  query: DayHistoryQuery,
): Promise<DayHistoryPage> {
  const day = await loadDayForActor(db, actor, dayId);
  const limit = query.limit ?? DEFAULT_LIMIT;
  const cursor = query.cursor ? decodeHistoryCursor(query.cursor) : null;
  const cursorDate = cursor ? new Date(cursor.t) : null;

  const rows = await db.attendance_change.findMany({
    where: {
      attendance_day_id: day.id,
      ...(cursor && cursorDate
        ? {
            OR: [
              { created_at: { gt: cursorDate } },
              { created_at: cursorDate, id: { gt: cursor.i } },
            ],
          }
        : {}),
    },
    orderBy: [{ created_at: "asc" }, { id: "asc" }],
    take: limit + 1,
    include: { user_account: { select: { full_name: true } } },
  });

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;

  const data: ChangeDto[] = pageRows.map((row) => ({
    actorName: row.user_account.full_name,
    reason: row.reason,
    oldValues: row.old_values as Record<string, unknown>,
    newValues: row.new_values as Record<string, unknown>,
    createdAt: row.created_at.toISOString(),
  }));

  const last = pageRows[pageRows.length - 1];
  return {
    data,
    meta: {
      hasMore,
      ...(hasMore && last
        ? {
            nextCursor: encodeHistoryCursor({
              t: last.created_at.toISOString(),
              i: last.id,
            }),
          }
        : {}),
    },
  };
}

const STATUS_COUNT_KEY: Readonly<Record<string, keyof ReportRowDto>> = {
  PRESENT: "present",
  HALF_DAY: "halfDay",
  WFH: "wfh",
  LEAVE: "leave",
  ABSENT: "absent",
  HOLIDAY: "holiday",
  WEEKLY_OFF: "weeklyOff",
};

type ReportPlacement = {
  readonly id: string;
  readonly employee_id: string;
  readonly project_id: string;
  readonly start_date: Date;
  readonly end_date: Date | null;
  readonly weekly_off_days: number[];
};

function expectedDates(
  placement: ReportPlacement,
  monthStart: Date,
  monthEndExclusive: Date,
  holidayKeys: ReadonlySet<string>,
): string[] {
  const dates: string[] = [];
  const startKey = formatDate(placement.start_date);
  const endKey = placement.end_date ? formatDate(placement.end_date) : null;
  for (
    let time = monthStart.getTime();
    time < monthEndExclusive.getTime();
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
    // N-02: holidays and weekly offs are not expected working days.
    if (holidayKeys.has(key)) {
      continue;
    }
    if (placement.weekly_off_days.includes(isoWeekday(date))) {
      continue;
    }
    dates.push(key);
  }
  return dates;
}

/**
 * TIME-03 — one `ReportRow` per in-scope employee: every status count plus the
 * number of expected days that were never marked (N-03).
 */
async function buildReportRows(
  db: AnyDb,
  actor: Actor,
  query: { readonly month: string; readonly projectId?: string },
): Promise<ReportRowDto[]> {
  const bounds = istMonthBounds(query.month);
  const monthStart = dateOnly(bounds.startDate);
  const monthEnd = dateOnly(bounds.endDate);
  const monthEndExclusive = dateOnly(bounds.endDateExclusive);

  const placements = await db.placement.findMany({
    where: {
      org_id: actor.orgId,
      voided_at: null,
      ...(query.projectId ? { project_id: query.projectId } : {}),
      start_date: { lte: monthEnd },
      OR: [{ end_date: null }, { end_date: { gte: monthStart } }],
      // N-10: a supervisor only reports on placements they supervise.
      ...(actor.role === "SUPERVISOR" ? { supervisor_id: actor.id } : {}),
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

  const placementIds = placements.map((placement) => placement.id);
  const projectIds = [...new Set(placements.map((p) => p.project_id))];

  const [holidays, days, names] = await Promise.all([
    db.holiday.findMany({
      where: {
        org_id: actor.orgId,
        holiday_date: { gte: monthStart, lt: monthEndExclusive },
        OR: [{ project_id: null }, { project_id: { in: projectIds } }],
      },
      select: { holiday_date: true },
    }),
    db.attendance_day.findMany({
      where: {
        org_id: actor.orgId,
        placement_id: { in: placementIds },
        work_date: { gte: monthStart, lt: monthEndExclusive },
      },
      select: {
        placement_id: true,
        employee_id: true,
        work_date: true,
        status: true,
      },
    }),
    employeeNames(
      db,
      [...new Set(placements.map((placement) => placement.employee_id))],
    ),
  ]);

  const holidayKeys = new Set(
    holidays.map((holiday) => formatDate(holiday.holiday_date)),
  );
  const markedKeys = new Set(
    days.map((day) => `${day.placement_id}|${formatDate(day.work_date)}`),
  );

  const byEmployee = new Map<string, ReportRowDto>();
  for (const placement of placements) {
    let row = byEmployee.get(placement.employee_id);
    if (!row) {
      row = {
        employeeId: placement.employee_id,
        name: names.get(placement.employee_id) ?? "",
        present: 0,
        halfDay: 0,
        wfh: 0,
        leave: 0,
        absent: 0,
        holiday: 0,
        weeklyOff: 0,
        unmarked: 0,
      };
      byEmployee.set(placement.employee_id, row);
    }
    for (const key of expectedDates(
      placement,
      monthStart,
      monthEndExclusive,
      holidayKeys,
    )) {
      if (!markedKeys.has(`${placement.id}|${key}`)) {
        row.unmarked += 1;
      }
    }
  }

  for (const day of days) {
    const row = byEmployee.get(day.employee_id);
    if (!row) {
      continue;
    }
    const key = STATUS_COUNT_KEY[day.status];
    if (key && key !== "employeeId" && key !== "name" && key !== "unmarked") {
      row[key] = (row[key] as number) + 1;
    }
  }

  return [...byEmployee.values()].sort((a, b) =>
    a.employeeId < b.employeeId ? -1 : a.employeeId > b.employeeId ? 1 : 0,
  );
}

export async function getAttendanceReport(
  db: AnyDb,
  actor: Actor,
  query: ReportQuery,
): Promise<ReportPage> {
  const rows = await buildReportRows(db, actor, query);
  const limit = query.limit ?? DEFAULT_LIMIT;
  const cursor = query.cursor ? decodeReportCursor(query.cursor) : null;
  const afterCursor = cursor
    ? rows.filter((row) => row.employeeId > cursor.i)
    : rows;
  const pageRows = afterCursor.slice(0, limit);
  const hasMore = afterCursor.length > limit;
  const last = pageRows[pageRows.length - 1];
  return {
    data: pageRows,
    meta: {
      hasMore,
      ...(hasMore && last
        ? { nextCursor: encodeReportCursor({ i: last.employeeId }) }
        : {}),
    },
  };
}

function csvField(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function renderReportCsv(rows: readonly ReportRowDto[]): string {
  const header = [
    "employeeId",
    "name",
    "present",
    "halfDay",
    "wfh",
    "leave",
    "absent",
    "holiday",
    "weeklyOff",
    "unmarked",
  ];
  const lines = rows.map((row) =>
    [
      row.employeeId,
      row.name,
      row.present,
      row.halfDay,
      row.wfh,
      row.leave,
      row.absent,
      row.holiday,
      row.weeklyOff,
      row.unmarked,
    ]
      .map(csvField)
      .join(","),
  );
  return `${[header.join(","), ...lines].join("\r\n")}\r\n`;
}

/**
 * TIME-03 — the CSV is generated on the server, stored in the private bucket
 * and returned as a ready `FileRef`; no amounts or identity data are exported.
 */
export async function exportAttendance(
  tx: DbClient,
  actor: Actor,
  input: ExportReq,
  context: { readonly requestId: string },
): Promise<ExportResult> {
  const rows = await buildReportRows(tx, actor, input);
  const csv = renderReportCsv(rows);
  const bytes = Buffer.from(csv, "utf8");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const fileId = randomUUID();
  const storageKey = `${actor.orgId}/attendance/${fileId}`;

  const storage = getFileStorage();
  await storage.putObject(storageKey, bytes, "text/csv; charset=utf-8");

  await tx.file_object.create({
    data: {
      id: fileId,
      org_id: actor.orgId,
      kind: "DOCUMENT",
      entity_type: "attendance_report",
      storage_key: storageKey,
      file_name: `attendance-${input.month}.csv`,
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
    action: "report.export",
    entityType: "file_object",
    entityId: fileId,
    result: "ALLOW",
    metadata: {
      month: input.month,
      projectId: input.projectId ?? null,
      rowCount: rows.length,
    },
    requestId: context.requestId,
  });

  return { fileId, status: "READY" };
}
