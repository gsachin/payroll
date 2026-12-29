import type { Prisma } from "../../../generated/prisma-target/client";
import { writeAuditLog } from "../../platform/audit";
import type { Actor } from "../../platform/auth";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError } from "../../platform/errors";
import { enqueueOutboxEvent } from "../../platform/outbox";
import { decryptPii, encryptPii, last4 } from "../../platform/piiCrypto";
import { consumeStepUpGrant } from "../identity/stepUpService";
import { spendLeaveDays } from "../leave/leaveService";
import { notifyUser } from "../activity/notificationService";
import {
  SENSITIVE_PROFILE_CHANGE_FIELDS,
  decodeRequestCursor,
  encodeRequestCursor,
  type RequestCancelInput,
  type RequestCreateInput,
  type RequestDecisionInput,
  type RequestListQuery,
  type RequestMessageBodyInput,
} from "./requestSchemas";

type AnyDb = DbClient | TargetPrismaClient;

const DEFAULT_LIMIT = 50;

const REQUEST_INCLUDE = {
  request_message: {
    include: { user_account: { select: { full_name: true } } },
    orderBy: [{ created_at: "asc" }, { id: "asc" }],
  },
  request_event: {
    orderBy: [{ created_at: "asc" }, { id: "asc" }],
  },
  leave_request_detail: {
    include: { leave_type: { select: { name: true } } },
  },
  expense_claim: true,
  profile_change_detail: true,
  timesheet_week: {
    include: {
      timesheet_day: { orderBy: [{ work_date: "asc" }] },
    },
  },
} satisfies Prisma.requestInclude;

type RequestRow = Prisma.requestGetPayload<{ include: typeof REQUEST_INCLUDE }>;

export type RequestMessageDto = {
  readonly id: string;
  readonly authorName: string;
  readonly body: string;
  readonly createdAt: string;
};

export type RequestDto = {
  readonly id: string;
  readonly type: string;
  readonly status: string;
  readonly summary: string;
  readonly details: Record<string, unknown>;
  readonly messages: readonly RequestMessageDto[];
  readonly version: number;
};

export type RequestPage = {
  readonly data: RequestDto[];
  readonly meta: { readonly hasMore: boolean; readonly nextCursor?: string };
};

export type RequestServiceContext = {
  readonly requestId: string;
  readonly now?: Date;
};

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function formatDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function parseDaysToCenti(value: string): bigint {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) {
    throw new Error(`Unexpected leave days value: ${value}`);
  }
  const sign = match[1] === "-" ? BigInt(-1) : BigInt(1);
  const whole = BigInt(match[2]!);
  const fraction = BigInt((match[3] ?? "").padEnd(2, "0") || "0");
  return sign * (whole * BigInt(100) + fraction);
}

function inclusiveDays(fromDate: string, toDate: string): number {
  const from = dateOnly(fromDate).getTime();
  const to = dateOnly(toDate).getTime();
  return Math.round((to - from) / 86_400_000) + 1;
}

function eachDate(fromDate: string, toDate: string): Date[] {
  const dates: Date[] = [];
  const from = dateOnly(fromDate);
  const to = dateOnly(toDate);
  for (
    let current = from.getTime();
    current <= to.getTime();
    current += 86_400_000
  ) {
    dates.push(new Date(current));
  }
  return dates;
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

async function auditDeny(
  rootPrisma: TargetPrismaClient,
  actor: Actor,
  action: string,
  entityType: string | null,
  entityId: string | null,
  reason: string,
  context: RequestServiceContext,
): Promise<void> {
  await writeAuditLog(rootPrisma, {
    orgId: actor.orgId,
    actorId: actor.id,
    action,
    entityType,
    entityId,
    result: "DENY",
    metadata: { reason },
    requestId: context.requestId,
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

async function findSupervisorForEmployee(
  db: AnyDb,
  orgId: string,
  employeeId: string,
  onDate: string | null,
): Promise<string | null> {
  const dateFilter = onDate
    ? {
        start_date: { lte: dateOnly(onDate) },
        OR: [
          { end_date: null },
          { end_date: { gte: dateOnly(onDate) } },
        ],
      }
    : {};
  const placement = await db.placement.findFirst({
    where: {
      org_id: orgId,
      employee_id: employeeId,
      voided_at: null,
      supervisor_id: { not: null },
      ...dateFilter,
    },
    select: { supervisor_id: true },
    orderBy: { start_date: "desc" },
  });
  return placement?.supervisor_id ?? null;
}

async function supervisedEmployeeIds(
  db: AnyDb,
  actor: Actor,
): Promise<string[]> {
  const placements = await db.placement.findMany({
    where: {
      org_id: actor.orgId,
      supervisor_id: actor.id,
      voided_at: null,
    },
    select: { employee_id: true },
  });
  return [...new Set(placements.map((row) => row.employee_id))];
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

function forbidden(): DomainError {
  return new DomainError(
    "FORBIDDEN",
    "You do not have permission to perform this action.",
  );
}

async function ensureCanView(
  db: AnyDb,
  actor: Actor,
  row: {
    requester_id: string;
    subject_employee_id: string;
    assigned_to_id: string | null;
  },
): Promise<void> {
  if (actor.role === "SUPER_ADMIN" || actor.role === "ADMIN") {
    return;
  }
  if (actor.role === "EMPLOYEE") {
    if (
      row.requester_id === actor.id ||
      row.subject_employee_id === actor.id
    ) {
      return;
    }
    throw forbidden();
  }
  if (actor.role === "SUPERVISOR") {
    if (
      row.requester_id === actor.id ||
      row.subject_employee_id === actor.id ||
      row.assigned_to_id === actor.id
    ) {
      return;
    }
    if (await isSupervisedEmployee(db, actor, row.subject_employee_id)) {
      return;
    }
    throw forbidden();
  }
  throw forbidden();
}

function eventPayload(row: RequestRow, eventType: string): Record<string, unknown> {
  const event = row.request_event.find((item) => item.event_type === eventType);
  return isPlainRecord(event?.payload) ? event.payload : {};
}

function buildDetails(row: RequestRow): Record<string, unknown> {
  if (row.type === "LEAVE" && row.leave_request_detail) {
    const detail = row.leave_request_detail;
    return {
      leaveTypeId: detail.leave_type_id,
      leaveTypeName: detail.leave_type.name,
      fromDate: formatDateOnly(detail.from_date),
      toDate: formatDateOnly(detail.to_date),
      requestedDays: Number(detail.requested_days.toString()),
      reason: detail.reason ?? null,
    };
  }
  if (row.type === "EXPENSE" && row.expense_claim) {
    const claim = row.expense_claim;
    return {
      amountPaise: Number(claim.amount_paise),
      approvedAmountPaise:
        claim.approved_amount_paise === null
          ? null
          : Number(claim.approved_amount_paise),
      expenseDate: formatDateOnly(claim.expense_date),
      category: claim.category,
      description: claim.description ?? null,
      receiptFileId: claim.receipt_file_id,
      payoutChannel: claim.payout_channel,
    };
  }
  if (
    row.type === "PAY_QUERY" ||
    row.type === "ASK_PAYROLL_ADMIN"
  ) {
    const payload = eventPayload(row, "CREATED");
    const details: Record<string, unknown> = {
      category: payload.category ?? null,
    };
    if (typeof payload.workDate === "string") {
      details.workDate = payload.workDate;
    }
    if (typeof payload.message === "string") {
      details.message = payload.message;
    }
    return details;
  }
  if (row.type === "PROFILE_CHANGE") {
    const payload = eventPayload(row, "CREATED");
    const changedFields = Array.isArray(payload.changedFields)
      ? payload.changedFields.filter(
          (item): item is string => typeof item === "string",
        )
      : [];
    return {
      changedFields,
      sensitive: payload.sensitive === true,
      redacted: true,
      applied: row.profile_change_detail?.applied_at !== null &&
        row.profile_change_detail?.applied_at !== undefined,
    };
  }
  if (row.type === "TIMESHEET") {
    const week = row.timesheet_week[0];
    if (!week) {
      return {};
    }
    return {
      weekStart: formatDateOnly(week.week_start),
      days: week.timesheet_day.map((day) => ({
        workDate: formatDateOnly(day.work_date),
        ...(day.placement_id ? { placementId: day.placement_id } : {}),
        status: day.status,
        ...(day.note !== null ? { note: day.note } : {}),
      })),
    };
  }
  return {};
}

function toRequestDto(row: RequestRow): RequestDto {
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    summary: row.summary,
    details: buildDetails(row),
    messages: row.request_message.map((message) => ({
      id: message.id,
      authorName: message.user_account.full_name,
      body: message.body,
      createdAt: message.created_at.toISOString(),
    })),
    version: row.version,
  };
}

async function loadRequestRow(
  db: AnyDb,
  orgId: string,
  id: string,
): Promise<RequestRow | null> {
  return db.request.findFirst({
    where: { id, org_id: orgId },
    include: REQUEST_INCLUDE,
  });
}

async function loadRequestDto(
  db: AnyDb,
  orgId: string,
  id: string,
): Promise<RequestDto> {
  const row = await loadRequestRow(db, orgId, id);
  if (!row) {
    throw new DomainError("NOT_FOUND", "Request was not found.");
  }
  return toRequestDto(row);
}

function creationEvents(
  tx: DbClient,
  requestId: string,
  actorId: string,
  eventType: string,
  payload: Record<string, unknown>,
) {
  return tx.request_event.create({
    data: {
      request_id: requestId,
      actor_id: actorId,
      event_type: eventType,
      payload: payload as Prisma.InputJsonValue,
    },
  });
}

export async function listRequests(
  db: AnyDb,
  actor: Actor,
  query: RequestListQuery,
  context?: RequestServiceContext,
): Promise<RequestPage> {
  void context;
  const limit = query.limit ?? DEFAULT_LIMIT;
  const cursor = query.cursor ? decodeRequestCursor(query.cursor) : null;
  const cursorDate = cursor ? new Date(cursor.c) : null;

  const scopeFilters: Prisma.requestWhereInput[] = [];
  if (actor.role === "EMPLOYEE") {
    scopeFilters.push({
      OR: [
        { requester_id: actor.id },
        { subject_employee_id: actor.id },
      ],
    });
  } else if (actor.role === "SUPERVISOR") {
    const teamIds = await supervisedEmployeeIds(db, actor);
    const visibility: Prisma.requestWhereInput[] = [
      { requester_id: actor.id },
      { subject_employee_id: actor.id },
      { assigned_to_id: actor.id },
    ];
    if (teamIds.length > 0) {
      visibility.push({ subject_employee_id: { in: teamIds } });
      visibility.push({ requester_id: { in: teamIds } });
    }
    scopeFilters.push({ OR: visibility });
  }

  const cursorFilter: Prisma.requestWhereInput[] =
    cursor && cursorDate
      ? [
          {
            OR: [
              { created_at: { lt: cursorDate } },
              { created_at: cursorDate, id: { lt: cursor.i } },
            ],
          },
        ]
      : [];

  const andFilters = [...scopeFilters, ...cursorFilter];
  const rows = await db.request.findMany({
    where: {
      org_id: actor.orgId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(andFilters.length > 0 ? { AND: andFilters } : {}),
    },
    include: REQUEST_INCLUDE,
    orderBy: [{ created_at: "desc" }, { id: "desc" }],
    take: limit + 1,
  });

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const last = pageRows[pageRows.length - 1];
  return {
    data: pageRows.map(toRequestDto),
    meta: {
      hasMore,
      ...(hasMore && last
        ? {
            nextCursor: encodeRequestCursor({
              c: last.created_at.toISOString(),
              i: last.id,
            }),
          }
        : {}),
    },
  };
}

async function requireGrantForProfileChange(
  tx: DbClient,
  rootPrisma: TargetPrismaClient,
  actor: Actor,
  sessionId: string | null,
  grantToken: string | null,
  context: RequestServiceContext,
): Promise<void> {
  if (!sessionId) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  if (!grantToken) {
    await auditDeny(
      rootPrisma,
      actor,
      "requests.createRequest",
      "user_account",
      actor.id,
      "step_up_required",
      context,
    );
    throw new DomainError(
      "STEP_UP_REQUIRED",
      "A valid X-Step-Up-Grant header is required.",
    );
  }
  await consumeStepUpGrant(tx, {
    sessionId,
    grant: grantToken,
    action: "createRequest",
    resourceId: actor.id,
    orgId: actor.orgId,
    actorId: actor.id,
    requestId: context.requestId,
    now: context.now ?? new Date(),
    onDeny: async (reason) => {
      await auditDeny(
        rootPrisma,
        actor,
        "stepUp.grant.consume",
        "step_up_grant",
        null,
        reason,
        context,
      );
    },
  });
}

async function assertLeaveBalance(
  tx: DbClient,
  actor: Actor,
  leaveTypeId: string,
  requestedDays: number,
): Promise<void> {
  const entries = await tx.leave_ledger_entry.findMany({
    where: {
      employee_id: actor.id,
      leave_type_id: leaveTypeId,
    },
    select: { days_delta: true },
  });
  let balanceCenti = BigInt(0);
  for (const entry of entries) {
    balanceCenti += parseDaysToCenti(entry.days_delta.toString());
  }
  const requestedCenti = BigInt(Math.round(requestedDays * 100));
  if (requestedCenti > balanceCenti) {
    throw new DomainError("BUSINESS_RULE", "Leave balance is insufficient.", {
      details: {
        code: "INSUFFICIENT_LEAVE_BALANCE",
        availableDays: Number(balanceCenti) / 100,
        requestedDays,
      },
    });
  }
}

async function assertNoLeaveOverlap(
  tx: DbClient,
  actor: Actor,
  fromDate: string,
  toDate: string,
): Promise<void> {
  const overlap = await tx.leave_request_detail.findFirst({
    where: {
      from_date: { lte: dateOnly(toDate) },
      to_date: { gte: dateOnly(fromDate) },
      request: {
        org_id: actor.orgId,
        subject_employee_id: actor.id,
        status: { in: ["WAITING", "APPROVED"] },
      },
    },
    select: { request_id: true },
  });
  if (overlap) {
    throw new DomainError(
      "BUSINESS_RULE",
      "Leave request overlaps an existing request.",
      {
        details: {
          code: "LEAVE_OVERLAP",
          requestId: overlap.request_id,
        },
      },
    );
  }
}

export async function createRequest(
  tx: DbClient,
  rootPrisma: TargetPrismaClient,
  actor: Actor,
  sessionId: string | null,
  grantToken: string | null,
  input: RequestCreateInput,
  context: RequestServiceContext,
): Promise<RequestDto> {
  const now = context.now ?? new Date();
  let assignedToId: string | null = null;
  let summary = "";
  let createdEventPayload: Record<string, unknown> = { type: input.type };

  if (input.type === "PROFILE_CHANGE") {
    const changes = input.changes ?? {};
    const changedFields = Object.keys(changes).sort();
    const sensitive = changedFields.some((field) =>
      SENSITIVE_PROFILE_CHANGE_FIELDS.has(field),
    );
    if (sensitive) {
      await requireGrantForProfileChange(
        tx,
        rootPrisma,
        actor,
        sessionId,
        grantToken,
        context,
      );
    }
    assignedToId =
      (await findSupervisorForEmployee(
        tx,
        actor.orgId,
        actor.id,
        null,
      )) ?? (await findAdminId(tx, actor.orgId));
    summary = `Profile change: ${changedFields.join(", ")}`;
    createdEventPayload = {
      type: "PROFILE_CHANGE",
      changedFields,
      sensitive,
    };
  } else if (input.type === "LEAVE") {
    const leaveType = await tx.leave_type.findFirst({
      where: {
        id: input.leaveTypeId!,
        org_id: actor.orgId,
        active: true,
      },
      select: { id: true, name: true },
    });
    if (!leaveType) {
      throw new DomainError("NOT_FOUND", "Leave type was not found.");
    }
    const fromDate = input.fromDate!;
    const toDate = input.toDate!;
    const requestedDays = inclusiveDays(fromDate, toDate);
    if (requestedDays <= 0) {
      throw validationError(
        "toDate",
        "INVALID",
        "toDate must be on or after fromDate.",
      );
    }
    await assertNoLeaveOverlap(tx, actor, fromDate, toDate);
    await assertLeaveBalance(tx, actor, leaveType.id, requestedDays);
    assignedToId = await findSupervisorForEmployee(
      tx,
      actor.orgId,
      actor.id,
      fromDate,
    );
    summary = `Leave ${leaveType.name}: ${fromDate} to ${toDate}`;
    createdEventPayload = {
      type: "LEAVE",
      leaveTypeId: leaveType.id,
      fromDate,
      toDate,
      requestedDays,
      reason: input.message ?? null,
    };
  } else if (input.type === "EXPENSE") {
    const receipt = await tx.file_object.findFirst({
      where: {
        id: input.receiptFileId!,
        org_id: actor.orgId,
      },
      select: { id: true, kind: true, status: true, uploaded_by: true },
    });
    if (!receipt) {
      throw new DomainError("NOT_FOUND", "Receipt file was not found.");
    }
    if (receipt.uploaded_by !== actor.id) {
      await auditDeny(
        rootPrisma,
        actor,
        "requests.createRequest",
        "file_object",
        receipt.id,
        "not_uploader",
        context,
      );
      throw forbidden();
    }
    if (receipt.kind !== "RECEIPT") {
      throw validationError(
        "receiptFileId",
        "INVALID",
        "receiptFileId must reference a RECEIPT file.",
      );
    }
    if (receipt.status !== "READY") {
      throw validationError(
        "receiptFileId",
        "INVALID",
        "Receipt file is not ready.",
      );
    }
    assignedToId =
      (await findSupervisorForEmployee(
        tx,
        actor.orgId,
        actor.id,
        input.expenseDate!,
      )) ?? (await findAdminId(tx, actor.orgId));
    summary = `Expense ${input.category}: ${input.amountPaise} paise on ${input.expenseDate}`;
    createdEventPayload = {
      type: "EXPENSE",
      amountPaise: input.amountPaise,
      expenseDate: input.expenseDate,
      category: input.category,
      receiptFileId: input.receiptFileId,
    };
  } else if (
    input.type === "PAY_QUERY" ||
    input.type === "ASK_PAYROLL_ADMIN"
  ) {
    assignedToId = await findAdminId(tx, actor.orgId);
    summary = `${input.type}: ${input.category}`;
    createdEventPayload = {
      type: input.type,
      category: input.category,
      ...(input.workDate ? { workDate: input.workDate } : {}),
      message: input.message,
    };
  } else if (input.type === "TIMESHEET") {
    assignedToId =
      (await findSupervisorForEmployee(tx, actor.orgId, actor.id, null)) ??
      (await findAdminId(tx, actor.orgId));
    summary = "Timesheet submission";
    createdEventPayload = { type: "TIMESHEET" };
  }

  const request = await tx.request.create({
    data: {
      org_id: actor.orgId,
      type: input.type,
      requester_id: actor.id,
      subject_employee_id: actor.id,
      assigned_to_id: assignedToId,
      status: "WAITING",
      summary,
      version: 1,
    },
  });

  await creationEvents(
    tx,
    request.id,
    actor.id,
    "CREATED",
    createdEventPayload,
  );

  if (input.type === "LEAVE") {
    const requestedDays = inclusiveDays(input.fromDate!, input.toDate!);
    await tx.leave_request_detail.create({
      data: {
        request_id: request.id,
        leave_type_id: input.leaveTypeId!,
        from_date: dateOnly(input.fromDate!),
        to_date: dateOnly(input.toDate!),
        requested_days: requestedDays.toFixed(2),
        reason: input.message ?? null,
      },
    });
  } else if (input.type === "EXPENSE") {
    await tx.expense_claim.create({
      data: {
        request_id: request.id,
        employee_id: actor.id,
        amount_paise: BigInt(input.amountPaise!),
        approved_amount_paise: null,
        expense_date: dateOnly(input.expenseDate!),
        category: input.category!,
        description: input.message ?? null,
        receipt_file_id: input.receiptFileId!,
        payout_channel: "PAYROLL",
      },
    });
  } else if (
    input.type === "PAY_QUERY" ||
    input.type === "ASK_PAYROLL_ADMIN"
  ) {
    const message = await tx.request_message.create({
      data: {
        request_id: request.id,
        author_id: actor.id,
        body: input.message!.trim(),
      },
    });
    await creationEvents(tx, request.id, actor.id, "COMMENTED", {
      messageId: message.id,
      initial: true,
    });
  } else if (input.type === "PROFILE_CHANGE") {
    const changes = input.changes ?? {};
    await tx.profile_change_detail.create({
      data: {
        request_id: request.id,
        requested_changes_enc: encryptPii(JSON.stringify(changes)),
        applied_at: null,
        applied_by: null,
      },
    });
  }

  await enqueueOutboxEvent(tx, {
    orgId: actor.orgId,
    eventType: "request.created",
    aggregateId: request.id,
    payload: {
      requestId: request.id,
      type: request.type,
      status: request.status,
    },
    availableAt: now,
  });

  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "requests.createRequest",
    entityType: "request",
    entityId: request.id,
    result: "ALLOW",
    metadata: {
      type: request.type,
      version: request.version,
    },
    requestId: context.requestId,
  });

  return loadRequestDto(tx, actor.orgId, request.id);
}

export async function getRequest(
  db: AnyDb,
  rootPrisma: TargetPrismaClient,
  actor: Actor,
  id: string,
  context: RequestServiceContext,
): Promise<RequestDto> {
  const row = await loadRequestRow(db, actor.orgId, id);
  if (!row) {
    throw new DomainError("NOT_FOUND", "Request was not found.");
  }
  try {
    await ensureCanView(db, actor, row);
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      await auditDeny(
        rootPrisma,
        actor,
        "requests.getRequest",
        "request",
        id,
        "out_of_scope",
        context,
      );
    }
    throw error;
  }
  return toRequestDto(row);
}

export async function addMessage(
  tx: DbClient,
  rootPrisma: TargetPrismaClient,
  actor: Actor,
  id: string,
  input: RequestMessageBodyInput,
  context: RequestServiceContext,
): Promise<RequestDto> {
  const now = context.now ?? new Date();
  const row = await loadRequestRow(tx, actor.orgId, id);
  if (!row) {
    throw new DomainError("NOT_FOUND", "Request was not found.");
  }
  try {
    await ensureCanView(tx, actor, row);
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      await auditDeny(
        rootPrisma,
        actor,
        "requests.addMessage",
        "request",
        id,
        "out_of_scope",
        context,
      );
    }
    throw error;
  }

  const message = await tx.request_message.create({
    data: {
      request_id: row.id,
      author_id: actor.id,
      body: input.body.trim(),
    },
  });
  await creationEvents(tx, row.id, actor.id, "COMMENTED", {
    messageId: message.id,
  });

  let resolved = false;
  if (
    (row.type === "PAY_QUERY" || row.type === "ASK_PAYROLL_ADMIN") &&
    (actor.role === "SUPER_ADMIN" || actor.role === "ADMIN") &&
    row.status === "WAITING"
  ) {
    const changed = await tx.request.updateMany({
      where: {
        id: row.id,
        org_id: actor.orgId,
        status: "WAITING",
        version: row.version,
      },
      data: { status: "ANSWERED", version: { increment: 1 } },
    });
    if (changed.count === 1) {
      resolved = true;
      await creationEvents(tx, row.id, actor.id, "ANSWERED", {
        messageId: message.id,
      });
    }
  }

  await enqueueOutboxEvent(tx, {
    orgId: actor.orgId,
    eventType: "request.message_added",
    aggregateId: row.id,
    payload: {
      requestId: row.id,
      messageId: message.id,
      resolved,
    },
    availableAt: now,
  });

  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "requests.addMessage",
    entityType: "request",
    entityId: row.id,
    result: "ALLOW",
    metadata: {
      messageId: message.id,
      statusChanged: resolved,
    },
    requestId: context.requestId,
  });

  return loadRequestDto(tx, actor.orgId, row.id);
}

async function loadPlacementForDate(
  tx: DbClient,
  orgId: string,
  employeeId: string,
  workDate: Date,
) {
  return tx.placement.findFirst({
    where: {
      org_id: orgId,
      employee_id: employeeId,
      voided_at: null,
      start_date: { lte: workDate },
      OR: [
        { end_date: null },
        { end_date: { gte: workDate } },
      ],
    },
    orderBy: { start_date: "desc" },
  });
}

async function applyApprovedAttendance(
  tx: DbClient,
  actor: Actor,
  requestId: string,
  input: {
    employeeId: string;
    workDate: Date;
    placementId: string | null;
    status: string;
    leaveTypeId: string | null;
    notes: string | null;
    reason: string;
  },
) {
  let placement = null;
  if (input.placementId) {
    placement = await tx.placement.findFirst({
      where: {
        id: input.placementId,
        org_id: actor.orgId,
        employee_id: input.employeeId,
      },
    });
  }
  if (!placement) {
    placement = await loadPlacementForDate(
      tx,
      actor.orgId,
      input.employeeId,
      input.workDate,
    );
  }
  if (!placement) {
    throw new DomainError(
      "BUSINESS_RULE",
      "No active placement covers the requested date.",
      {
        details: {
          code: "NO_ACTIVE_PLACEMENT",
          workDate: formatDateOnly(input.workDate),
        },
      },
    );
  }
  const jobRole = await tx.job_role.findFirst({
    where: { id: placement.job_role_id },
    select: {
      cost_rate_paise: true,
      bill_rate_paise: true,
      night_allowance_paise: true,
      other_allowance_paise: true,
    },
  });
  const existing = await tx.attendance_day.findUnique({
    where: {
      employee_id_work_date_shift_no: {
        employee_id: input.employeeId,
        work_date: input.workDate,
        shift_no: 1,
      },
    },
  });
  if (existing) {
    const updated = await tx.attendance_day.update({
      where: { id: existing.id },
      data: {
        status: input.status,
        leave_type_id:
          input.leaveTypeId !== null
            ? input.leaveTypeId
            : existing.leave_type_id,
        marked_by_id: actor.id,
        mark_source: "APPROVAL",
        notes: input.notes ?? existing.notes,
        version: { increment: 1 },
      },
    });
    await tx.attendance_change.create({
      data: {
        attendance_day_id: updated.id,
        actor_id: actor.id,
        reason: input.reason,
        old_values: {
          status: existing.status,
          isNightShift: existing.is_night_shift,
          version: existing.version,
        },
        new_values: {
          status: updated.status,
          isNightShift: updated.is_night_shift,
          version: updated.version,
        },
        source_request_id: requestId,
      },
    });
    return updated;
  }
  const created = await tx.attendance_day.create({
    data: {
      org_id: actor.orgId,
      employee_id: input.employeeId,
      placement_id: placement.id,
      work_date: input.workDate,
      shift_no: 1,
      is_night_shift: false,
      status: input.status,
      leave_type_id: input.leaveTypeId,
      overtime_minutes: 0,
      cost_rate_paise:
        placement.cost_rate_paise ?? jobRole?.cost_rate_paise ?? BigInt(0),
      bill_rate_paise:
        placement.bill_rate_paise ?? jobRole?.bill_rate_paise ?? BigInt(0),
      night_allowance_paise: BigInt(0),
      other_allowance_paise:
        placement.other_allowance_paise ??
        jobRole?.other_allowance_paise ??
        BigInt(0),
      marked_by_id: actor.id,
      mark_source: "APPROVAL",
      notes: input.notes,
      version: 1,
    },
  });
  await tx.attendance_change.create({
    data: {
      attendance_day_id: created.id,
      actor_id: actor.id,
      reason: input.reason,
      old_values: {
        status: null,
        isNightShift: null,
        version: null,
      },
      new_values: {
        status: created.status,
        isNightShift: created.is_night_shift,
        version: created.version,
      },
      source_request_id: requestId,
    },
  });
  return created;
}

async function applyLeaveApproval(
  tx: DbClient,
  actor: Actor,
  row: RequestRow,
  context: RequestServiceContext,
): Promise<void> {
  const detail = row.leave_request_detail;
  if (!detail) {
    throw new DomainError(
      "CONFLICT",
      "Leave request detail is missing.",
    );
  }
  const requestedDays = Number(detail.requested_days.toString());
  await spendLeaveDays(tx, actor, {
    employeeId: row.subject_employee_id,
    leaveTypeId: detail.leave_type_id,
    days: requestedDays,
    effectiveDate: formatDateOnly(detail.from_date),
    requestId: row.id,
    note: `Approved leave request ${row.id}`,
  });

  const reason = `Approved leave request ${row.id}`;
  const dates = eachDate(
    formatDateOnly(detail.from_date),
    formatDateOnly(detail.to_date),
  );
  for (const workDate of dates) {
    await applyApprovedAttendance(tx, actor, row.id, {
      employeeId: row.subject_employee_id,
      workDate,
      placementId: null,
      status: "LEAVE",
      leaveTypeId: detail.leave_type_id,
      notes: detail.reason,
      reason,
    });
  }
  await creationEvents(tx, row.id, actor.id, "ATTENDANCE_CHANGE_LINKED", {
    kind: "LEAVE",
    fromDate: formatDateOnly(detail.from_date),
    toDate: formatDateOnly(detail.to_date),
    days: dates.length,
  });
  void context;
}

async function applyExpenseApproval(
  tx: DbClient,
  actor: Actor,
  row: RequestRow,
  input: RequestDecisionInput,
): Promise<void> {
  const claim = row.expense_claim;
  if (!claim) {
    throw new DomainError("CONFLICT", "Expense claim detail is missing.");
  }
  const approvedAmount =
    input.approvedAmountPaise !== undefined
      ? BigInt(input.approvedAmountPaise)
      : claim.amount_paise;
  if (approvedAmount > claim.amount_paise) {
    throw validationError(
      "approvedAmountPaise",
      "INVALID",
      "approvedAmountPaise must not exceed the claimed amount.",
    );
  }
  await tx.expense_claim.update({
    where: { request_id: row.id },
    data: { approved_amount_paise: approvedAmount },
  });
  await enqueueOutboxEvent(tx, {
    orgId: actor.orgId,
    eventType: "expense.approved",
    aggregateId: row.id,
    payload: {
      requestId: row.id,
      employeeId: claim.employee_id,
      approvedAmountPaise: Number(approvedAmount),
    },
  });
}

async function applyTimesheetApproval(
  tx: DbClient,
  actor: Actor,
  row: RequestRow,
): Promise<void> {
  const week = row.timesheet_week[0];
  if (!week) {
    throw new DomainError("CONFLICT", "Timesheet week is missing.");
  }
  const orderedDays = [...week.timesheet_day].sort(
    (a, b) => a.work_date.getTime() - b.work_date.getTime(),
  );
  for (const day of orderedDays) {
    await applyApprovedAttendance(tx, actor, row.id, {
      employeeId: week.employee_id,
      workDate: day.work_date,
      placementId: day.placement_id,
      status: day.status,
      leaveTypeId: null,
      notes: day.note,
      reason: `Approved timesheet week ${formatDateOnly(week.week_start)}`,
    });
  }
  await tx.timesheet_week.update({
    where: { id: week.id },
    data: { status: "APPROVED", version: { increment: 1 } },
  });
  await creationEvents(tx, row.id, actor.id, "ATTENDANCE_CHANGE_LINKED", {
    kind: "TIMESHEET",
    weekStart: formatDateOnly(week.week_start),
    days: orderedDays.length,
  });
}

async function applyProfileApproval(
  tx: DbClient,
  actor: Actor,
  row: RequestRow,
  context: RequestServiceContext,
): Promise<void> {
  const detail = row.profile_change_detail;
  if (!detail) {
    throw new DomainError(
      "CONFLICT",
      "Profile change detail is missing.",
    );
  }
  const decrypted = decryptPii(detail.requested_changes_enc);
  const parsed = JSON.parse(decrypted) as unknown;
  if (!isPlainRecord(parsed)) {
    throw new DomainError("CONFLICT", "Profile change detail is invalid.");
  }
  const changes = parsed;
  const data: Prisma.user_accountUpdateManyMutationInput = {
    version: { increment: 1 },
  };
  if (typeof changes.fullName === "string") {
    data.full_name = changes.fullName;
  }
  if (typeof changes.mobile === "string") {
    data.mobile = changes.mobile;
  }
  if (typeof changes.bankAccountName === "string") {
    data.bank_account_name_enc = encryptPii(changes.bankAccountName);
  }
  if (typeof changes.bankAccountNumber === "string") {
    data.bank_account_no_enc = encryptPii(changes.bankAccountNumber);
    data.bank_last4 = last4(changes.bankAccountNumber);
  }
  if (typeof changes.bankIfsc === "string") {
    data.bank_ifsc_enc = encryptPii(changes.bankIfsc);
  }
  if (typeof changes.idNumber === "string") {
    data.id_number_enc = encryptPii(changes.idNumber);
    data.id_last4 = last4(changes.idNumber);
  }
  const now = context.now ?? new Date();
  const updated = await tx.user_account.updateMany({
    where: {
      id: row.subject_employee_id,
      org_id: actor.orgId,
    },
    data,
  });
  if (updated.count !== 1) {
    throw new DomainError("NOT_FOUND", "Employee was not found.");
  }
  await tx.profile_change_detail.update({
    where: { request_id: row.id },
    data: { applied_at: now, applied_by: actor.id },
  });
  const sensitive = Object.keys(changes).some((field) =>
    SENSITIVE_PROFILE_CHANGE_FIELDS.has(field),
  );
  if (sensitive) {
    await tx.device_session.updateMany({
      where: {
        user_id: row.subject_employee_id,
        revoked_at: null,
      },
      data: { revoked_at: now },
    });
  }
  await notifyUser(tx, {
    orgId: actor.orgId,
    userId: row.subject_employee_id,
    type: "PROFILE_CHANGE_APPROVED",
    deepLink: `/requests/${row.id}`,
  });
  await creationEvents(tx, row.id, actor.id, "PROFILE_APPLIED", {
    appliedFields: Object.keys(changes).sort(),
  });
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "profileChange.applied",
    entityType: "user_account",
    entityId: row.subject_employee_id,
    result: "ALLOW",
    metadata: {
      requestId: row.id,
      fields: Object.keys(changes).sort(),
    },
    requestId: context.requestId,
  });
  await enqueueOutboxEvent(tx, {
    orgId: actor.orgId,
    eventType: "profile.changed",
    aggregateId: row.id,
    payload: {
      requestId: row.id,
      userId: row.subject_employee_id,
    },
    availableAt: now,
  });
}

export async function decideRequest(
  tx: DbClient,
  rootPrisma: TargetPrismaClient,
  actor: Actor,
  id: string,
  input: RequestDecisionInput,
  context: RequestServiceContext,
): Promise<RequestDto> {
  const row = await loadRequestRow(tx, actor.orgId, id);
  if (!row) {
    throw new DomainError("NOT_FOUND", "Request was not found.");
  }
  if (actor.role === "SUPERVISOR") {
    const inScope =
      (await isSupervisedEmployee(tx, actor, row.subject_employee_id)) ||
      (row.assigned_to_id === actor.id &&
        row.requester_id !== actor.id &&
        row.subject_employee_id !== actor.id);
    if (!inScope) {
      await auditDeny(
        rootPrisma,
        actor,
        "requests.decideRequest",
        "request",
        id,
        "out_of_scope",
        context,
      );
      throw forbidden();
    }
  } else if (actor.role !== "ADMIN" && actor.role !== "SUPER_ADMIN") {
    throw forbidden();
  }

  if (row.version !== input.version) {
    throw new DomainError(
      "VERSION_CONFLICT",
      "Request was modified by another request.",
      { details: { currentVersion: row.version } },
    );
  }
  if (row.status !== "WAITING") {
    throw new DomainError(
      "CONFLICT",
      "Request has already been decided.",
      { details: { status: row.status } },
    );
  }

  const nextStatus =
    input.decision === "APPROVE"
      ? "APPROVED"
      : input.decision === "RETURN"
        ? "RETURNED"
        : "REJECTED";

  const claimed = await tx.request.updateMany({
    where: {
      id: row.id,
      org_id: actor.orgId,
      version: input.version,
      status: "WAITING",
    },
    data: {
      status: nextStatus,
      version: { increment: 1 },
    },
  });
  if (claimed.count !== 1) {
    const current = await tx.request.findFirst({
      where: { id: row.id, org_id: actor.orgId },
      select: { version: true, status: true },
    });
    if (!current) {
      throw new DomainError("NOT_FOUND", "Request was not found.");
    }
    if (current.version !== input.version) {
      throw new DomainError(
        "VERSION_CONFLICT",
        "Request was modified by another request.",
        { details: { currentVersion: current.version } },
      );
    }
    throw new DomainError(
      "CONFLICT",
      "Request has already been decided.",
      { details: { status: current.status } },
    );
  }

  const now = context.now ?? new Date();
  if (input.decision === "APPROVE") {
    if (row.type === "LEAVE") {
      await applyLeaveApproval(tx, actor, row, context);
    } else if (row.type === "EXPENSE") {
      await applyExpenseApproval(tx, actor, row, input);
    } else if (row.type === "TIMESHEET") {
      await applyTimesheetApproval(tx, actor, row);
    } else if (row.type === "PROFILE_CHANGE") {
      await applyProfileApproval(tx, actor, row, context);
    }
  } else if (row.type === "TIMESHEET" && row.timesheet_week[0]) {
    await tx.timesheet_week.update({
      where: { id: row.timesheet_week[0].id },
      data: { status: "RETURNED", version: { increment: 1 } },
    });
  }

  await creationEvents(
    tx,
    row.id,
    actor.id,
    nextStatus,
    {
      decision: input.decision,
      comment: input.comment ?? null,
      version: row.version + 1,
    },
  );

  await enqueueOutboxEvent(tx, {
    orgId: actor.orgId,
    eventType: "request.decided",
    aggregateId: row.id,
    payload: {
      requestId: row.id,
      type: row.type,
      decision: input.decision,
      status: nextStatus,
    },
    availableAt: now,
  });

  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "requests.decideRequest",
    entityType: "request",
    entityId: row.id,
    result: "ALLOW",
    metadata: {
      decision: input.decision,
      type: row.type,
      version: row.version + 1,
    },
    requestId: context.requestId,
  });

  return loadRequestDto(tx, actor.orgId, row.id);
}

async function compensateApprovedLeave(
  tx: DbClient,
  actor: Actor,
  row: RequestRow,
  reason: string,
): Promise<void> {
  const detail = row.leave_request_detail;
  if (!detail) return;
  const today = formatDateOnly(new Date());
  await tx.leave_ledger_entry.create({
    data: {
      employee_id: row.subject_employee_id,
      leave_type_id: detail.leave_type_id,
      entry_type: "CANCELLATION",
      days_delta: detail.requested_days.toString(),
      effective_date: dateOnly(today),
      request_id: row.id,
      created_by: actor.id,
      note: reason,
    },
  });
  const changes = await tx.attendance_change.findMany({
    where: { source_request_id: row.id },
    select: { attendance_day_id: true },
  });
  const dayIds = [...new Set(changes.map((change) => change.attendance_day_id))];
  for (const dayId of dayIds) {
    const day = await tx.attendance_day.findUnique({ where: { id: dayId } });
    if (!day || day.status !== "LEAVE") continue;
    const updated = await tx.attendance_day.update({
      where: { id: day.id },
      data: {
        status: "ABSENT",
        leave_type_id: null,
        marked_by_id: actor.id,
        mark_source: "APPROVAL",
        version: { increment: 1 },
      },
    });
    await tx.attendance_change.create({
      data: {
        attendance_day_id: updated.id,
        actor_id: actor.id,
        reason: `Leave request cancelled: ${reason}`,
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
        source_request_id: row.id,
      },
    });
  }
}

export async function cancelRequest(
  tx: DbClient,
  rootPrisma: TargetPrismaClient,
  actor: Actor,
  id: string,
  input: RequestCancelInput,
  context: RequestServiceContext,
): Promise<RequestDto> {
  const row = await loadRequestRow(tx, actor.orgId, id);
  if (!row) {
    throw new DomainError("NOT_FOUND", "Request was not found.");
  }
  try {
    await ensureCanView(tx, actor, row);
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      await auditDeny(
        rootPrisma,
        actor,
        "requests.cancelRequest",
        "request",
        id,
        "out_of_scope",
        context,
      );
    }
    throw error;
  }
  if (row.version !== input.version) {
    throw new DomainError(
      "VERSION_CONFLICT",
      "Request was modified by another request.",
      { details: { currentVersion: row.version } },
    );
  }
  const canCancelApprovedLeave =
    row.type === "LEAVE" && row.status === "APPROVED";
  if (
    row.status !== "WAITING" &&
    row.status !== "RETURNED" &&
    !canCancelApprovedLeave
  ) {
    throw new DomainError(
      "CONFLICT",
      "Request can no longer be cancelled.",
      { details: { status: row.status } },
    );
  }

  const claimed = await tx.request.updateMany({
    where: {
      id: row.id,
      org_id: actor.orgId,
      version: input.version,
      status: row.status,
    },
    data: {
      status: "CANCELLED",
      version: { increment: 1 },
    },
  });
  if (claimed.count !== 1) {
    const current = await tx.request.findFirst({
      where: { id: row.id, org_id: actor.orgId },
      select: { version: true, status: true },
    });
    if (!current) {
      throw new DomainError("NOT_FOUND", "Request was not found.");
    }
    if (current.version !== input.version) {
      throw new DomainError(
        "VERSION_CONFLICT",
        "Request was modified by another request.",
        { details: { currentVersion: current.version } },
      );
    }
    throw new DomainError(
      "CONFLICT",
      "Request can no longer be cancelled.",
      { details: { status: current.status } },
    );
  }

  if (canCancelApprovedLeave) {
    await compensateApprovedLeave(tx, actor, row, input.reason);
  }
  await creationEvents(tx, row.id, actor.id, "CANCELLED", {
    reason: input.reason,
    version: row.version + 1,
  });
  await enqueueOutboxEvent(tx, {
    orgId: actor.orgId,
    eventType: "request.cancelled",
    aggregateId: row.id,
    payload: {
      requestId: row.id,
      type: row.type,
      reason: input.reason,
    },
    availableAt: context.now ?? new Date(),
  });
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "requests.cancelRequest",
    entityType: "request",
    entityId: row.id,
    result: "ALLOW",
    metadata: {
      type: row.type,
      version: row.version + 1,
    },
    requestId: context.requestId,
  });
  return loadRequestDto(tx, actor.orgId, row.id);
}
