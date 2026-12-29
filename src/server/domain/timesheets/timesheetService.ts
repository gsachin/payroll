import type { Prisma } from "../../../generated/prisma-target/client";
import { writeAuditLog } from "../../platform/audit";
import type { Actor } from "../../platform/auth";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError } from "../../platform/errors";
import { enqueueOutboxEvent } from "../../platform/outbox";
import type { TimesheetSaveInput } from "../requests/requestSchemas";

type AnyDb = DbClient | TargetPrismaClient;

export type TimesheetDayDto = {
  readonly workDate: string;
  readonly placementId?: string;
  readonly status: string;
  readonly note?: string;
};

export type TimesheetDto = {
  readonly id: string;
  readonly weekStart: string;
  readonly days: readonly TimesheetDayDto[];
  readonly submit: boolean;
  readonly status: string;
  readonly version: number;
};

export type TimesheetServiceContext = {
  readonly requestId: string;
  readonly now?: Date;
};

const TIMESHEET_WEEK_INCLUDE = {
  timesheet_day: { orderBy: [{ work_date: "asc" }] },
  user_account: { select: { org_id: true } },
} satisfies Prisma.timesheet_weekInclude;

type TimesheetWeekRow = Prisma.timesheet_weekGetPayload<{
  include: typeof TIMESHEET_WEEK_INCLUDE;
}>;

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function formatDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function validationError(
  pathName: string,
  code: string,
  message: string,
): DomainError {
  return new DomainError("VALIDATION_FAILED", message, {
    fields: [{ path: pathName, code, message }],
  });
}

function forbidden(): DomainError {
  return new DomainError(
    "FORBIDDEN",
    "You do not have permission to perform this action.",
  );
}

function toTimesheetDto(row: TimesheetWeekRow): TimesheetDto {
  return {
    id: row.id,
    weekStart: formatDateOnly(row.week_start),
    days: row.timesheet_day.map((day) => ({
      workDate: formatDateOnly(day.work_date),
      ...(day.placement_id ? { placementId: day.placement_id } : {}),
      status: day.status,
      ...(day.note !== null ? { note: day.note } : {}),
    })),
    submit: row.status === "SUBMITTED" || row.status === "APPROVED",
    status: row.status,
    version: row.version,
  };
}

async function loadWeekRow(
  db: AnyDb,
  orgId: string,
  id: string,
): Promise<TimesheetWeekRow | null> {
  return db.timesheet_week.findFirst({
    where: {
      id,
      user_account: { org_id: orgId },
    },
    include: TIMESHEET_WEEK_INCLUDE,
  });
}

async function findAdminId(db: AnyDb, orgId: string): Promise<string | null> {
  const admin = await db.user_account.findFirst({
    where: {
      org_id: orgId,
      role: { in: ["ADMIN", "SUPER_ADMIN"] },
      status: "ACTIVE",
    },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  return admin?.id ?? null;
}

async function findSupervisorId(
  db: AnyDb,
  orgId: string,
  employeeId: string,
): Promise<string | null> {
  const placement = await db.placement.findFirst({
    where: {
      org_id: orgId,
      employee_id: employeeId,
      voided_at: null,
      supervisor_id: { not: null },
    },
    select: { supervisor_id: true },
    orderBy: { start_date: "desc" },
  });
  return placement?.supervisor_id ?? null;
}

async function validatePlacements(
  tx: DbClient,
  actor: Actor,
  input: TimesheetSaveInput,
): Promise<void> {
  const placementIds = [
    ...new Set(
      input.days
        .map((day) => day.placementId)
        .filter((id): id is string => typeof id === "string"),
    ),
  ];
  if (placementIds.length === 0) return;
  const placements = await tx.placement.findMany({
    where: {
      id: { in: placementIds },
      org_id: actor.orgId,
      employee_id: actor.id,
      voided_at: null,
    },
    select: { id: true, start_date: true, end_date: true },
  });
  const byId = new Map(placements.map((placement) => [placement.id, placement]));
  input.days.forEach((day, index) => {
    if (!day.placementId) return;
    const placement = byId.get(day.placementId);
    if (!placement) {
      throw validationError(
        `days.${index}.placementId`,
        "INVALID",
        "placementId does not reference an active placement for this employee.",
      );
    }
    const workDate = dateOnly(day.workDate);
    if (
      workDate < placement.start_date ||
      (placement.end_date !== null && workDate > placement.end_date)
    ) {
      throw validationError(
        `days.${index}.placementId`,
        "INVALID",
        "placementId does not cover the timesheet day.",
      );
    }
  });
}

async function createTimesheetRequest(
  tx: DbClient,
  actor: Actor,
  week: TimesheetWeekRow,
  input: TimesheetSaveInput,
): Promise<string> {
  const assignedToId =
    (await findSupervisorId(tx, actor.orgId, actor.id)) ??
    (await findAdminId(tx, actor.orgId));
  const summary = `Timesheet week of ${input.weekStart}`;
  const request = await tx.request.create({
    data: {
      org_id: actor.orgId,
      type: "TIMESHEET",
      requester_id: actor.id,
      subject_employee_id: actor.id,
      assigned_to_id: assignedToId,
      status: "WAITING",
      summary,
      version: 1,
    },
  });
  await tx.request_event.create({
    data: {
      request_id: request.id,
      actor_id: actor.id,
      event_type: "CREATED",
      payload: {
        type: "TIMESHEET",
        timesheetWeekId: week.id,
        weekStart: input.weekStart,
        daysCount: input.days.length,
      } as Prisma.InputJsonValue,
    },
  });
  await tx.timesheet_week.update({
    where: { id: week.id },
    data: { request_id: request.id },
  });
  await enqueueOutboxEvent(tx, {
    orgId: actor.orgId,
    eventType: "request.created",
    aggregateId: request.id,
    payload: {
      requestId: request.id,
      type: "TIMESHEET",
      status: request.status,
      timesheetWeekId: week.id,
    },
  });
  return request.id;
}

export async function saveTimesheet(
  tx: DbClient,
  actor: Actor,
  input: TimesheetSaveInput,
  context: TimesheetServiceContext,
): Promise<TimesheetDto> {
  const now = context.now ?? new Date();
  await validatePlacements(tx, actor, input);
  const weekStart = dateOnly(input.weekStart);
  const existing = await tx.timesheet_week.findFirst({
    where: {
      employee_id: actor.id,
      week_start: weekStart,
    },
    include: TIMESHEET_WEEK_INCLUDE,
  });

  if (existing) {
    if (existing.version !== input.version) {
      throw new DomainError(
        "VERSION_CONFLICT",
        "Timesheet was modified by another request.",
        { details: { currentVersion: existing.version } },
      );
    }
    if (existing.status === "APPROVED" || existing.status === "SUBMITTED") {
      throw new DomainError(
        "CONFLICT",
        "Timesheet can no longer be modified.",
        { details: { status: existing.status } },
      );
    }
  } else if (input.version !== 0) {
    throw new DomainError(
      "VERSION_CONFLICT",
      "Timesheet does not exist at the requested version.",
      { details: { currentVersion: 0 } },
    );
  }

  const nextStatus = input.submit ? "SUBMITTED" : "DRAFT";
  let weekId: string;
  if (existing) {
    const updated = await tx.timesheet_week.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        version: { increment: 1 },
        ...(existing.status === "RETURNED" ? { request_id: null } : {}),
      },
    });
    weekId = updated.id;
    await tx.timesheet_day.deleteMany({
      where: { timesheet_week_id: weekId },
    });
  } else {
    const created = await tx.timesheet_week.create({
      data: {
        employee_id: actor.id,
        week_start: weekStart,
        status: nextStatus,
        version: 1,
      },
    });
    weekId = created.id;
  }

  await tx.timesheet_day.createMany({
    data: input.days.map((day) => ({
      timesheet_week_id: weekId,
      work_date: dateOnly(day.workDate),
      placement_id: day.placementId ?? null,
      status: day.status,
      note: day.note ?? null,
    })),
  });

  let loaded = await loadWeekRow(tx, actor.orgId, weekId);
  if (!loaded) {
    throw new DomainError("NOT_FOUND", "Timesheet was not found.");
  }

  if (
    input.submit &&
    (loaded.request_id === null || existing?.status === "RETURNED")
  ) {
    await createTimesheetRequest(tx, actor, loaded, input);
    loaded = await loadWeekRow(tx, actor.orgId, weekId);
    if (!loaded) {
      throw new DomainError("NOT_FOUND", "Timesheet was not found.");
    }
  }

  if (input.submit) {
    await enqueueOutboxEvent(tx, {
      orgId: actor.orgId,
      eventType: "timesheet.submitted",
      aggregateId: weekId,
      payload: {
        timesheetWeekId: weekId,
        employeeId: actor.id,
        weekStart: input.weekStart,
      },
      availableAt: now,
    });
  }

  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "timesheets.saveTimesheet",
    entityType: "timesheet_week",
    entityId: weekId,
    result: "ALLOW",
    metadata: {
      weekStart: input.weekStart,
      submit: input.submit,
      status: loaded.status,
      version: loaded.version,
    },
    requestId: context.requestId,
  });

  return toTimesheetDto(loaded);
}

async function isSupervisedEmployee(
  db: AnyDb,
  actor: Actor,
  employeeId: string,
): Promise<boolean> {
  const placement = await db.placement.findFirst({
    where: {
      org_id: actor.orgId,
      supervisor_id: actor.id,
      employee_id: employeeId,
      voided_at: null,
    },
    select: { id: true },
  });
  return placement !== null;
}

export async function getTimesheet(
  db: AnyDb,
  actor: Actor,
  id: string,
  context: TimesheetServiceContext,
): Promise<TimesheetDto> {
  const row = await loadWeekRow(db, actor.orgId, id);
  if (!row) {
    throw new DomainError("NOT_FOUND", "Timesheet was not found.");
  }
  if (actor.role === "EMPLOYEE") {
    if (row.employee_id !== actor.id) {
      await writeAuditLog(db as DbClient, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "timesheets.getTimesheet",
        entityType: "timesheet_week",
        entityId: id,
        result: "DENY",
        metadata: { reason: "out_of_scope" },
        requestId: context.requestId,
      });
      throw forbidden();
    }
  } else if (actor.role === "SUPERVISOR") {
    if (
      row.employee_id !== actor.id &&
      !(await isSupervisedEmployee(db, actor, row.employee_id))
    ) {
      await writeAuditLog(db as DbClient, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "timesheets.getTimesheet",
        entityType: "timesheet_week",
        entityId: id,
        result: "DENY",
        metadata: { reason: "out_of_scope" },
        requestId: context.requestId,
      });
      throw forbidden();
    }
  } else if (actor.role !== "ADMIN" && actor.role !== "SUPER_ADMIN") {
    throw forbidden();
  }
  return toTimesheetDto(row);
}
