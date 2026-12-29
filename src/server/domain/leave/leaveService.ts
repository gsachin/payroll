import type { Prisma } from "../../../generated/prisma-target/client";
import { writeAuditLog } from "../../platform/audit";
import type { Actor } from "../../platform/auth";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError } from "../../platform/errors";
import { requireCapability } from "../identity/capabilities";
import { isValidDateOnly } from "../policy/policySchemas";
import {
  decodeLeaveCursor,
  encodeLeaveCursor,
  type LeaveBalancesQuery,
  type LeaveTypeCreateInput,
  type LeaveTypesQuery,
  type LeaveTypeUpdateInput,
} from "./leaveSchemas";

type AnyDb = DbClient | TargetPrismaClient;

const DEFAULT_LIMIT = 50;

export type LeaveTypeDto = {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly paid: boolean;
  readonly billable: boolean;
  readonly annualDays: number;
  readonly active: boolean;
};

export type LeaveBalanceDto = {
  readonly leaveTypeId: string;
  readonly name: string;
  readonly balanceDays: number;
};

export type LeavePage<T> = {
  readonly data: T[];
  readonly meta: { readonly hasMore: boolean; readonly nextCursor?: string };
};

type LeaveTypeRow = {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly paid: boolean;
  readonly billable: boolean;
  readonly annual_days: Prisma.Decimal;
  readonly active: boolean;
};

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}

/**
 * Leave days are stored as numeric(6,2). All arithmetic runs on integer
 * centi-days parsed from the exact decimal string, never floating point.
 */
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

function formatDaysCenti(value: bigint): string {
  const negative = value < BigInt(0);
  const absolute = negative ? -value : value;
  const whole = absolute / BigInt(100);
  const fraction = (absolute % BigInt(100)).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${whole}.${fraction}`;
}

function daysNumber(value: bigint): number {
  return Number(value) / 100;
}

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function toLeaveTypeDto(row: LeaveTypeRow): LeaveTypeDto {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    paid: row.paid,
    billable: row.billable,
    annualDays: daysNumber(parseDaysToCenti(row.annual_days.toString())),
    active: row.active,
  };
}

function paginationState(query: { cursor?: string; limit?: number }): {
  cursor: { c: string; i: string } | null;
  limit: number;
} {
  return {
    cursor: query.cursor ? decodeLeaveCursor(query.cursor) : null,
    limit: query.limit ?? DEFAULT_LIMIT,
  };
}

function pageMeta<T extends { code: string; id: string }>(
  rows: readonly T[],
  limit: number,
): { page: T[]; hasMore: boolean; meta: LeavePage<unknown>["meta"] } {
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : [...rows];
  const last = page[page.length - 1];
  return {
    page,
    hasMore,
    meta: {
      hasMore,
      ...(hasMore && last
        ? { nextCursor: encodeLeaveCursor({ c: last.code, i: last.id }) }
        : {}),
    },
  };
}

function duplicateCodeError(): DomainError {
  return new DomainError("DUPLICATE", "Leave type code already exists.", {
    fields: [
      {
        path: "code",
        code: "DUPLICATE",
        message: "Leave type code already exists.",
      },
    ],
  });
}

/**
 * REQ-02 / T50: employee self balance by leave type, derived solely from
 * leave_ledger_entry. Active types with no ledger rows are returned as zero.
 */
export async function getLeaveBalances(
  db: AnyDb,
  actor: Actor,
  query: LeaveBalancesQuery,
): Promise<LeavePage<LeaveBalanceDto>> {
  const { cursor, limit } = paginationState(query);
  const rows = await db.leave_type.findMany({
    where: {
      org_id: actor.orgId,
      active: true,
      ...(cursor
        ? {
            OR: [
              { code: { gt: cursor.c } },
              { code: cursor.c, id: { gt: cursor.i } },
            ],
          }
        : {}),
    },
    orderBy: [{ code: "asc" }, { id: "asc" }],
    take: limit + 1,
  });
  const { page, meta } = pageMeta(rows, limit);
  const ids = page.map((row) => row.id);
  const sums =
    ids.length === 0
      ? []
      : await db.leave_ledger_entry.groupBy({
          by: ["leave_type_id"],
          where: {
            employee_id: actor.id,
            leave_type_id: { in: ids },
          },
          _sum: { days_delta: true },
        });
  const centsByType = new Map<string, bigint>();
  for (const group of sums) {
    const total = group._sum.days_delta;
    centsByType.set(
      group.leave_type_id,
      total === null ? BigInt(0) : parseDaysToCenti(total.toString()),
    );
  }
  const data = page.map((row) => ({
    leaveTypeId: row.id,
    name: row.name,
    balanceDays: daysNumber(centsByType.get(row.id) ?? BigInt(0)),
  }));
  return { data, meta };
}

export async function listLeaveTypes(
  db: AnyDb,
  actor: Actor,
  query: LeaveTypesQuery,
): Promise<LeavePage<LeaveTypeDto>> {
  requireCapability(actor, "auth.self");
  const { cursor, limit } = paginationState(query);
  const rows = await db.leave_type.findMany({
    where: {
      org_id: actor.orgId,
      ...(cursor
        ? {
            OR: [
              { code: { gt: cursor.c } },
              { code: cursor.c, id: { gt: cursor.i } },
            ],
          }
        : {}),
    },
    orderBy: [{ code: "asc" }, { id: "asc" }],
    take: limit + 1,
  });
  const { page, meta } = pageMeta(rows, limit);
  return { data: page.map(toLeaveTypeDto), meta };
}

export async function createLeaveType(
  tx: DbClient,
  actor: Actor,
  input: LeaveTypeCreateInput,
  context: { readonly requestId: string },
): Promise<LeaveTypeDto> {
  requireCapability(actor, "admin.org");
  let created: LeaveTypeRow;
  try {
    created = await tx.leave_type.create({
      data: {
        org_id: actor.orgId,
        code: input.code,
        name: input.name,
        paid: input.paid,
        billable: input.billable,
        annual_days: formatDaysCenti(
          parseDaysToCenti(String(input.annualDays)),
        ),
        active: input.active ?? true,
      },
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw duplicateCodeError();
    }
    throw error;
  }
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "leaveType.create",
    entityType: "leave_type",
    entityId: created.id,
    result: "ALLOW",
    metadata: { code: created.code, active: created.active },
    requestId: context.requestId,
  });
  return toLeaveTypeDto(created);
}

export async function updateLeaveType(
  tx: DbClient,
  actor: Actor,
  id: string,
  input: LeaveTypeUpdateInput,
  context: { readonly requestId: string },
): Promise<LeaveTypeDto> {
  requireCapability(actor, "admin.org");
  const existing = await tx.leave_type.findFirst({
    where: { id, org_id: actor.orgId },
  });
  if (!existing) {
    throw new DomainError("NOT_FOUND", "Leave type was not found.");
  }
  const data: {
    code?: string;
    name?: string;
    paid?: boolean;
    billable?: boolean;
    annual_days?: string;
    active?: boolean;
  } = {};
  if (input.code !== undefined) data.code = input.code;
  if (input.name !== undefined) data.name = input.name;
  if (input.paid !== undefined) data.paid = input.paid;
  if (input.billable !== undefined) data.billable = input.billable;
  if (input.annualDays !== undefined) {
    data.annual_days = formatDaysCenti(
      parseDaysToCenti(String(input.annualDays)),
    );
  }
  if (input.active !== undefined) data.active = input.active;

  let updated: LeaveTypeRow;
  try {
    updated = await tx.leave_type.update({
      where: { id: existing.id },
      data,
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw duplicateCodeError();
    }
    throw error;
  }
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "leaveType.update",
    entityType: "leave_type",
    entityId: updated.id,
    result: "ALLOW",
    metadata: { code: updated.code, active: updated.active },
    requestId: context.requestId,
  });
  return toLeaveTypeDto(updated);
}

export type SpendLeaveInput = {
  readonly employeeId: string;
  readonly leaveTypeId: string;
  readonly days: number;
  readonly effectiveDate: string;
  readonly requestId?: string;
  readonly note?: string;
};

export type LeaveSpendResult = {
  readonly leaveTypeId: string;
  readonly balanceDays: number;
};

function daysInputToCenti(days: number): bigint {
  if (
    typeof days !== "number" ||
    !Number.isFinite(days) ||
    days <= 0 ||
    Math.abs(days * 100 - Math.round(days * 100)) > 1e-6
  ) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "days must be a positive number with at most two decimal places.",
      {
        fields: [
          {
            path: "days",
            code: "INVALID",
            message:
              "days must be a positive number with at most two decimal places.",
          },
        ],
      },
    );
  }
  return BigInt(Math.round(days * 100));
}

/**
 * T50 ledger primitive reused by T51 leave approval: serialises spending for
 * one employee/leave type with a transaction-scoped advisory lock, sums the
 * ledger, refuses to go negative and appends a USAGE row. Callers must hold an
 * open transaction (the lock is released when that transaction ends).
 */
export async function spendLeaveDays(
  tx: DbClient,
  actor: Actor,
  input: SpendLeaveInput,
): Promise<LeaveSpendResult> {
  const requested = daysInputToCenti(input.days);
  if (!isValidDateOnly(input.effectiveDate)) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "effectiveDate must be a YYYY-MM-DD date.",
      {
        fields: [
          {
            path: "effectiveDate",
            code: "INVALID",
            message: "effectiveDate must be a YYYY-MM-DD date.",
          },
        ],
      },
    );
  }
  const leaveType = await tx.leave_type.findFirst({
    where: { id: input.leaveTypeId, org_id: actor.orgId, active: true },
    select: { id: true },
  });
  if (!leaveType) {
    throw new DomainError("NOT_FOUND", "Leave type was not found.");
  }
  const employee = await tx.user_account.findFirst({
    where: { id: input.employeeId, org_id: actor.orgId },
    select: { id: true },
  });
  if (!employee) {
    throw new DomainError("NOT_FOUND", "Employee was not found.");
  }

  const lockKey = `leave:${actor.orgId}:${input.employeeId}:${input.leaveTypeId}`;
  await tx.$queryRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0)) IS NULL AS locked
  `;

  const entries = await tx.leave_ledger_entry.findMany({
    where: {
      employee_id: input.employeeId,
      leave_type_id: input.leaveTypeId,
    },
    select: { days_delta: true },
  });
  let balanceCenti = BigInt(0);
  for (const entry of entries) {
    balanceCenti += parseDaysToCenti(entry.days_delta.toString());
  }
  if (requested > balanceCenti) {
    throw new DomainError("BUSINESS_RULE", "Leave balance is insufficient.", {
      details: {
        code: "INSUFFICIENT_LEAVE_BALANCE",
        availableDays: daysNumber(balanceCenti),
        requestedDays: input.days,
      },
    });
  }

  await tx.leave_ledger_entry.create({
    data: {
      employee_id: input.employeeId,
      leave_type_id: input.leaveTypeId,
      entry_type: "USAGE",
      days_delta: formatDaysCenti(-requested),
      effective_date: dateOnly(input.effectiveDate),
      ...(input.requestId ? { request_id: input.requestId } : {}),
      created_by: actor.id,
      note: input.note ?? null,
    },
  });

  return {
    leaveTypeId: input.leaveTypeId,
    balanceDays: daysNumber(balanceCenti - requested),
  };
}
