import { requireCapability } from "../identity/capabilities";
import type { Actor } from "../../platform/auth";
import { writeAuditLog } from "../../platform/audit";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError } from "../../platform/errors";
import type {
  ClientCreateInput,
  ClientUpdateInput,
  HolidayCreateInput,
  JobRoleCreateInput,
  JobRoleUpdateInput,
  ListSetupQuery,
  PlacementCreateInput,
  PlacementListQuery,
  PlacementUpdateInput,
  ProjectCreateInput,
  ProjectUpdateInput,
} from "./setupSchemas";

type AnyDb = DbClient | TargetPrismaClient;

export type ClientDto = {
  readonly id: string;
  readonly name: string;
  readonly addressLine: string;
  readonly city: string;
  readonly state: string;
  readonly stateCode: string;
  readonly pinCode: string;
  readonly country: string;
  readonly gstin?: string;
  readonly contactName?: string;
  readonly contactMobile?: string;
  readonly status: "ACTIVE" | "ARCHIVED";
  readonly version: number;
};

export type ProjectDto = {
  readonly id: string;
  readonly kind: "CLIENT" | "INTERNAL";
  readonly clientId?: string;
  readonly name: string;
  readonly status: string;
  readonly startDate: string;
  readonly endDate?: string;
  readonly siteAddress?: string;
  readonly siteCity?: string;
  readonly siteState?: string;
  readonly siteStateCode?: string;
  readonly sitePinCode?: string;
  readonly version: number;
};

export type JobRoleDto = {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly billRatePaise: number;
  readonly costRatePaise: number;
  readonly nightAllowancePaise: number;
  readonly otherAllowancePaise: number;
  readonly active: boolean;
  readonly version: number;
};

export type PlacementDto = {
  readonly id: string;
  readonly employeeId: string;
  readonly projectId: string;
  readonly jobRoleId: string;
  readonly supervisorId?: string;
  readonly startDate: string;
  readonly endDate?: string;
  readonly endReason?: string;
  readonly billRatePaise?: number;
  readonly costRatePaise?: number;
  readonly nightAllowancePaise?: number;
  readonly otherAllowancePaise?: number;
  readonly defaultNightShift: boolean;
  readonly weeklyOffDays: number[];
  readonly version: number;
};

export type HolidayDto = {
  readonly id: string;
  readonly projectId?: string;
  readonly date: string;
  readonly name: string;
  readonly paid: boolean;
  readonly billable: boolean;
};

export type PageMeta = {
  readonly hasMore: boolean;
  readonly nextCursor?: string;
};

export type SetupPage<T> = {
  readonly data: T[];
  readonly meta: PageMeta;
};

type ClientRow = {
  id: string;
  name: string;
  address_line: string;
  city: string;
  state: string;
  state_code: string;
  pin_code: string;
  country: string;
  gstin: string | null;
  contact_name: string | null;
  contact_mobile: string | null;
  status: string;
  version: number;
};

type ProjectRow = {
  id: string;
  kind: string;
  client_id: string | null;
  name: string;
  status: string;
  start_date: Date;
  end_date: Date | null;
  site_address: string | null;
  site_city: string | null;
  site_state: string | null;
  site_state_code: string | null;
  site_pin_code: string | null;
  version: number;
};

type JobRoleRow = {
  id: string;
  code: string;
  name: string;
  bill_rate_paise: bigint;
  cost_rate_paise: bigint;
  night_allowance_paise: bigint;
  other_allowance_paise: bigint;
  active: boolean;
  version: number;
};

type PlacementRow = {
  id: string;
  employee_id: string;
  project_id: string;
  job_role_id: string;
  supervisor_id: string | null;
  start_date: Date;
  end_date: Date | null;
  end_reason: string | null;
  cost_rate_paise: bigint | null;
  bill_rate_paise: bigint | null;
  night_allowance_paise: bigint | null;
  other_allowance_paise: bigint | null;
  default_night_shift: boolean;
  weekly_off_days: number[];
  version: number;
};

type HolidayRow = {
  id: string;
  project_id: string | null;
  holiday_date: Date;
  name: string;
  paid: boolean;
  billable: boolean;
};

const DEFAULT_LIMIT = 50;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}

function validationError(
  path: string,
  code: string,
  message: string,
): DomainError {
  return new DomainError("VALIDATION_FAILED", message, {
    fields: [{ path, code, message }],
  });
}

function versionConflict(entityName: string, currentVersion: number): DomainError {
  return new DomainError(
    "VERSION_CONFLICT",
    `${entityName} was modified by another request.`,
    { details: { currentVersion } },
  );
}

function encodeCursor(id: string): string {
  return Buffer.from(JSON.stringify({ id }), "utf8").toString("base64url");
}

function decodeCursor(cursor: string): string {
  try {
    const decoded = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    ) as { id?: unknown };
    if (typeof decoded.id !== "string" || !UUID_PATTERN.test(decoded.id)) {
      throw new Error("invalid cursor");
    }
    return decoded.id;
  } catch {
    throw validationError("cursor", "INVALID", "Cursor is invalid.");
  }
}

function paginateRows<T extends { id: string }>(
  rows: T[],
  limit: number,
): { rows: T[]; meta: PageMeta } {
  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const last = pageRows[pageRows.length - 1];
  return {
    rows: pageRows,
    meta: {
      hasMore,
      ...(hasMore && last ? { nextCursor: encodeCursor(last.id) } : {}),
    },
  };
}

function parseDateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function formatDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function nullableText(value: string | undefined): string | null {
  if (value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toClientDto(row: ClientRow): ClientDto {
  return {
    id: row.id,
    name: row.name,
    addressLine: row.address_line,
    city: row.city,
    state: row.state,
    stateCode: row.state_code.trim(),
    pinCode: row.pin_code,
    country: row.country,
    ...(row.gstin ? { gstin: row.gstin } : {}),
    ...(row.contact_name ? { contactName: row.contact_name } : {}),
    ...(row.contact_mobile ? { contactMobile: row.contact_mobile } : {}),
    status: row.status === "ARCHIVED" ? "ARCHIVED" : "ACTIVE",
    version: row.version,
  };
}

function toProjectDto(row: ProjectRow): ProjectDto {
  return {
    id: row.id,
    kind: row.kind === "INTERNAL" ? "INTERNAL" : "CLIENT",
    ...(row.client_id ? { clientId: row.client_id } : {}),
    name: row.name,
    status: row.status,
    startDate: formatDateOnly(row.start_date),
    ...(row.end_date ? { endDate: formatDateOnly(row.end_date) } : {}),
    ...(row.site_address ? { siteAddress: row.site_address } : {}),
    ...(row.site_city ? { siteCity: row.site_city } : {}),
    ...(row.site_state ? { siteState: row.site_state } : {}),
    ...(row.site_state_code
      ? { siteStateCode: row.site_state_code.trim() }
      : {}),
    ...(row.site_pin_code ? { sitePinCode: row.site_pin_code } : {}),
    version: row.version,
  };
}

function toJobRoleDto(row: JobRoleRow): JobRoleDto {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    billRatePaise: Number(row.bill_rate_paise),
    costRatePaise: Number(row.cost_rate_paise),
    nightAllowancePaise: Number(row.night_allowance_paise),
    otherAllowancePaise: Number(row.other_allowance_paise),
    active: row.active,
    version: row.version,
  };
}

function toPlacementDto(row: PlacementRow): PlacementDto {
  return {
    id: row.id,
    employeeId: row.employee_id,
    projectId: row.project_id,
    jobRoleId: row.job_role_id,
    ...(row.supervisor_id ? { supervisorId: row.supervisor_id } : {}),
    startDate: formatDateOnly(row.start_date),
    ...(row.end_date ? { endDate: formatDateOnly(row.end_date) } : {}),
    ...(row.end_reason ? { endReason: row.end_reason } : {}),
    ...(row.bill_rate_paise !== null
      ? { billRatePaise: Number(row.bill_rate_paise) }
      : {}),
    ...(row.cost_rate_paise !== null
      ? { costRatePaise: Number(row.cost_rate_paise) }
      : {}),
    ...(row.night_allowance_paise !== null
      ? { nightAllowancePaise: Number(row.night_allowance_paise) }
      : {}),
    ...(row.other_allowance_paise !== null
      ? { otherAllowancePaise: Number(row.other_allowance_paise) }
      : {}),
    defaultNightShift: row.default_night_shift,
    weeklyOffDays: row.weekly_off_days,
    version: row.version,
  };
}

function toHolidayDto(row: HolidayRow): HolidayDto {
  return {
    id: row.id,
    ...(row.project_id ? { projectId: row.project_id } : {}),
    date: formatDateOnly(row.holiday_date),
    name: row.name,
    paid: row.paid,
    billable: row.billable,
  };
}

export async function listClients(
  db: AnyDb,
  actor: Actor,
  query: ListSetupQuery,
): Promise<SetupPage<ClientDto>> {
  const limit = query.limit ?? DEFAULT_LIMIT;
  const cursorId = query.cursor ? decodeCursor(query.cursor) : null;
  const rows = await db.client.findMany({
    where: {
      org_id: actor.orgId,
      ...(cursorId ? { id: { gt: cursorId } } : {}),
    },
    orderBy: { id: "asc" },
    take: limit + 1,
  });
  const page = paginateRows(rows, limit);
  return { data: page.rows.map(toClientDto), meta: page.meta };
}

export async function createClient(
  tx: DbClient,
  actor: Actor,
  input: ClientCreateInput,
  context: { requestId: string },
): Promise<ClientDto> {
  requireCapability(actor, "admin.org");
  try {
    const created = await tx.client.create({
      data: {
        org_id: actor.orgId,
        name: input.name,
        address_line: input.addressLine,
        city: input.city,
        state: input.state,
        state_code: input.stateCode,
        pin_code: input.pinCode,
        country: input.country,
        gstin: nullableText(input.gstin),
        contact_name: nullableText(input.contactName),
        contact_mobile: nullableText(input.contactMobile),
        status: input.status ?? "ACTIVE",
        version: 1,
      },
    });
    await writeAuditLog(tx, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "client.create",
      entityType: "client",
      entityId: created.id,
      result: "ALLOW",
      metadata: { status: created.status, version: created.version },
      requestId: context.requestId,
    });
    return toClientDto(created);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new DomainError("DUPLICATE", "Client name already exists.", {
        fields: [
          {
            path: "name",
            code: "DUPLICATE",
            message: "Client name already exists.",
          },
        ],
      });
    }
    throw error;
  }
}

export async function updateClient(
  tx: DbClient,
  actor: Actor,
  id: string,
  input: ClientUpdateInput,
  context: { requestId: string },
): Promise<ClientDto> {
  requireCapability(actor, "admin.org");
  const existing = await tx.client.findFirst({
    where: { id, org_id: actor.orgId },
  });
  if (!existing) {
    throw new DomainError("NOT_FOUND", "Client was not found.");
  }
  if (existing.version !== input.version) {
    throw versionConflict("Client", existing.version);
  }

  let updatedCount = 0;
  try {
    const result = await tx.client.updateMany({
      where: { id, org_id: actor.orgId, version: input.version },
      data: {
        name: input.name,
        address_line: input.addressLine,
        city: input.city,
        state: input.state,
        state_code: input.stateCode,
        pin_code: input.pinCode,
        country: input.country,
        gstin: nullableText(input.gstin),
        contact_name: nullableText(input.contactName),
        contact_mobile: nullableText(input.contactMobile),
        status: input.status ?? existing.status,
        version: { increment: 1 },
      },
    });
    updatedCount = result.count;
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new DomainError("DUPLICATE", "Client name already exists.", {
        fields: [
          {
            path: "name",
            code: "DUPLICATE",
            message: "Client name already exists.",
          },
        ],
      });
    }
    throw error;
  }

  if (updatedCount !== 1) {
    const current = await tx.client.findFirst({
      where: { id, org_id: actor.orgId },
      select: { version: true },
    });
    if (!current) {
      throw new DomainError("NOT_FOUND", "Client was not found.");
    }
    throw versionConflict("Client", current.version);
  }

  const updated = await tx.client.findUniqueOrThrow({ where: { id } });
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "client.update",
    entityType: "client",
    entityId: id,
    result: "ALLOW",
    metadata: {
      previousVersion: input.version,
      version: updated.version,
      status: updated.status,
    },
    requestId: context.requestId,
  });
  return toClientDto(updated);
}

export async function listProjects(
  db: AnyDb,
  actor: Actor,
  query: ListSetupQuery,
): Promise<SetupPage<ProjectDto>> {
  const limit = query.limit ?? DEFAULT_LIMIT;
  const cursorId = query.cursor ? decodeCursor(query.cursor) : null;
  const rows = await db.project.findMany({
    where: {
      org_id: actor.orgId,
      ...(cursorId ? { id: { gt: cursorId } } : {}),
    },
    orderBy: { id: "asc" },
    take: limit + 1,
  });
  const page = paginateRows(rows, limit);
  return { data: page.rows.map(toProjectDto), meta: page.meta };
}

async function resolveProjectClientId(
  tx: DbClient,
  actor: Actor,
  input: { kind: "CLIENT" | "INTERNAL"; clientId?: string },
): Promise<string | null> {
  if (input.kind === "INTERNAL") {
    return null;
  }
  if (!input.clientId) {
    throw validationError(
      "clientId",
      "REQUIRED",
      "clientId is required for CLIENT projects.",
    );
  }
  const client = await tx.client.findFirst({
    where: { id: input.clientId, org_id: actor.orgId },
    select: { id: true },
  });
  if (!client) {
    throw validationError(
      "clientId",
      "INVALID",
      "Client was not found in this organization.",
    );
  }
  return client.id;
}

export async function createProject(
  tx: DbClient,
  actor: Actor,
  input: ProjectCreateInput,
  context: { requestId: string },
): Promise<ProjectDto> {
  requireCapability(actor, "admin.org");
  const clientId = await resolveProjectClientId(tx, actor, input);
  const created = await tx.project.create({
    data: {
      org_id: actor.orgId,
      kind: input.kind,
      client_id: clientId,
      name: input.name,
      status: input.status,
      start_date: parseDateOnly(input.startDate),
      end_date: input.endDate ? parseDateOnly(input.endDate) : null,
      site_address: nullableText(input.siteAddress),
      site_city: nullableText(input.siteCity),
      site_state: nullableText(input.siteState),
      site_state_code: nullableText(input.siteStateCode),
      site_pin_code: nullableText(input.sitePinCode),
      version: 1,
    },
  });
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "project.create",
    entityType: "project",
    entityId: created.id,
    result: "ALLOW",
    metadata: {
      kind: created.kind,
      status: created.status,
      clientId: created.client_id,
      version: created.version,
    },
    requestId: context.requestId,
  });
  return toProjectDto(created);
}

export async function updateProject(
  tx: DbClient,
  actor: Actor,
  id: string,
  input: ProjectUpdateInput,
  context: { requestId: string },
): Promise<ProjectDto> {
  requireCapability(actor, "admin.org");
  const existing = await tx.project.findFirst({
    where: { id, org_id: actor.orgId },
  });
  if (!existing) {
    throw new DomainError("NOT_FOUND", "Project was not found.");
  }
  if (existing.version !== input.version) {
    throw versionConflict("Project", existing.version);
  }
  const clientId = await resolveProjectClientId(tx, actor, input);
  const updatedCount = await tx.project.updateMany({
    where: { id, org_id: actor.orgId, version: input.version },
    data: {
      kind: input.kind,
      client_id: clientId,
      name: input.name,
      status: input.status,
      start_date: parseDateOnly(input.startDate),
      end_date: input.endDate ? parseDateOnly(input.endDate) : null,
      site_address: nullableText(input.siteAddress),
      site_city: nullableText(input.siteCity),
      site_state: nullableText(input.siteState),
      site_state_code: nullableText(input.siteStateCode),
      site_pin_code: nullableText(input.sitePinCode),
      version: { increment: 1 },
    },
  });
  if (updatedCount.count !== 1) {
    const current = await tx.project.findFirst({
      where: { id, org_id: actor.orgId },
      select: { version: true },
    });
    if (!current) {
      throw new DomainError("NOT_FOUND", "Project was not found.");
    }
    throw versionConflict("Project", current.version);
  }
  const updated = await tx.project.findUniqueOrThrow({ where: { id } });
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "project.update",
    entityType: "project",
    entityId: id,
    result: "ALLOW",
    metadata: {
      previousVersion: input.version,
      version: updated.version,
      status: updated.status,
      kind: updated.kind,
    },
    requestId: context.requestId,
  });
  return toProjectDto(updated);
}

export async function listJobRoles(
  db: AnyDb,
  actor: Actor,
  query: ListSetupQuery,
): Promise<SetupPage<JobRoleDto>> {
  const limit = query.limit ?? DEFAULT_LIMIT;
  const cursorId = query.cursor ? decodeCursor(query.cursor) : null;
  const rows = await db.job_role.findMany({
    where: {
      org_id: actor.orgId,
      ...(cursorId ? { id: { gt: cursorId } } : {}),
    },
    orderBy: { id: "asc" },
    take: limit + 1,
  });
  const page = paginateRows(rows, limit);
  return { data: page.rows.map(toJobRoleDto), meta: page.meta };
}

export async function createJobRole(
  tx: DbClient,
  actor: Actor,
  input: JobRoleCreateInput,
  context: { requestId: string },
): Promise<JobRoleDto> {
  requireCapability(actor, "admin.org");
  try {
    const created = await tx.job_role.create({
      data: {
        org_id: actor.orgId,
        code: input.code,
        name: input.name,
        bill_rate_paise: BigInt(input.billRatePaise),
        cost_rate_paise: BigInt(input.costRatePaise),
        night_allowance_paise: BigInt(input.nightAllowancePaise),
        other_allowance_paise: BigInt(input.otherAllowancePaise),
        active: input.active ?? true,
        version: 1,
      },
    });
    await writeAuditLog(tx, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "jobRole.create",
      entityType: "job_role",
      entityId: created.id,
      result: "ALLOW",
      metadata: { code: created.code, active: created.active },
      requestId: context.requestId,
    });
    return toJobRoleDto(created);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new DomainError("DUPLICATE", "Job role code already exists.", {
        fields: [
          {
            path: "code",
            code: "DUPLICATE",
            message: "Job role code already exists.",
          },
        ],
      });
    }
    throw error;
  }
}

export async function updateJobRole(
  tx: DbClient,
  actor: Actor,
  id: string,
  input: JobRoleUpdateInput,
  context: { requestId: string },
): Promise<JobRoleDto> {
  requireCapability(actor, "admin.org");
  const existing = await tx.job_role.findFirst({
    where: { id, org_id: actor.orgId },
  });
  if (!existing) {
    throw new DomainError("NOT_FOUND", "Job role was not found.");
  }
  if (existing.version !== input.version) {
    throw versionConflict("Job role", existing.version);
  }

  let updatedCount = 0;
  try {
    const result = await tx.job_role.updateMany({
      where: { id, org_id: actor.orgId, version: input.version },
      data: {
        code: input.code,
        name: input.name,
        bill_rate_paise: BigInt(input.billRatePaise),
        cost_rate_paise: BigInt(input.costRatePaise),
        night_allowance_paise: BigInt(input.nightAllowancePaise),
        other_allowance_paise: BigInt(input.otherAllowancePaise),
        active: input.active ?? existing.active,
        version: { increment: 1 },
      },
    });
    updatedCount = result.count;
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new DomainError("DUPLICATE", "Job role code already exists.", {
        fields: [
          {
            path: "code",
            code: "DUPLICATE",
            message: "Job role code already exists.",
          },
        ],
      });
    }
    throw error;
  }

  if (updatedCount !== 1) {
    const current = await tx.job_role.findFirst({
      where: { id, org_id: actor.orgId },
      select: { version: true },
    });
    if (!current) {
      throw new DomainError("NOT_FOUND", "Job role was not found.");
    }
    throw versionConflict("Job role", current.version);
  }

  const updated = await tx.job_role.findUniqueOrThrow({ where: { id } });
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "jobRole.update",
    entityType: "job_role",
    entityId: id,
    result: "ALLOW",
    metadata: {
      previousVersion: input.version,
      version: updated.version,
      code: updated.code,
      active: updated.active,
    },
    requestId: context.requestId,
  });
  return toJobRoleDto(updated);
}

function isExclusionConstraintError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as {
    code?: unknown;
    message?: unknown;
    meta?: unknown;
  };
  if (candidate.code === "P2004" || candidate.code === "23P01") {
    return true;
  }
  if (typeof candidate.meta === "object" && candidate.meta !== null) {
    const meta = candidate.meta as {
      code?: unknown;
      database_error?: unknown;
      driverAdapterError?: unknown;
    };
    if (meta.code === "23P01") return true;
    if (
      typeof meta.database_error === "string" &&
      meta.database_error.includes("exclusion constraint")
    ) {
      return true;
    }
    if (
      typeof meta.driverAdapterError === "object" &&
      meta.driverAdapterError !== null
    ) {
      const nested = meta.driverAdapterError as {
        cause?: unknown;
        message?: unknown;
      };
      const text = `${String(nested.message ?? "")} ${String(nested.cause ?? "")}`;
      if (text.includes("23P01") || text.includes("exclusion constraint")) {
        return true;
      }
    }
  }
  return (
    typeof candidate.message === "string" &&
    (candidate.message.includes("23P01") ||
      candidate.message.includes("exclusion constraint"))
  );
}

function isOrphanAttendanceConstraintError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as { message?: unknown; meta?: unknown };
  const message =
    typeof candidate.message === "string" ? candidate.message : "";
  if (message.includes("orphan attendance")) return true;
  if (typeof candidate.meta === "object" && candidate.meta !== null) {
    return JSON.stringify(candidate.meta).includes("orphan attendance");
  }
  return false;
}

function placementOverlapError(
  conflictingPlacementId: string,
): DomainError {
  return new DomainError(
    "CONFLICT",
    "Placement overlaps an existing placement for this employee.",
    { details: { conflictingPlacementId } },
  );
}

function orphanAttendanceError(attendanceDayId?: string): DomainError {
  return new DomainError(
    "BUSINESS_RULE",
    "Placement cannot be shortened or transferred because attendance is already marked on days outside the new placement dates.",
    attendanceDayId ? { details: { attendanceDayId } } : {},
  );
}

async function findOverlappingPlacement(
  tx: DbClient,
  actor: Actor,
  input: {
    employeeId: string;
    startDate: Date;
    endDate: Date | null;
    excludeId?: string;
  },
): Promise<{ id: string } | null> {
  return tx.placement.findFirst({
    where: {
      org_id: actor.orgId,
      employee_id: input.employeeId,
      voided_at: null,
      ...(input.excludeId ? { id: { not: input.excludeId } } : {}),
      ...(input.endDate ? { start_date: { lte: input.endDate } } : {}),
      OR: [{ end_date: null }, { end_date: { gte: input.startDate } }],
    },
    select: { id: true },
  });
}

async function validatePlacementReferences(
  tx: DbClient,
  actor: Actor,
  input: PlacementCreateInput | PlacementUpdateInput,
): Promise<void> {
  const employee = await tx.user_account.findFirst({
    where: { id: input.employeeId, org_id: actor.orgId },
    select: { id: true },
  });
  if (!employee) {
    throw validationError(
      "employeeId",
      "INVALID",
      "Employee was not found in this organization.",
    );
  }
  const project = await tx.project.findFirst({
    where: { id: input.projectId, org_id: actor.orgId },
    select: { id: true },
  });
  if (!project) {
    throw validationError(
      "projectId",
      "INVALID",
      "Project was not found in this organization.",
    );
  }
  const jobRole = await tx.job_role.findFirst({
    where: { id: input.jobRoleId, org_id: actor.orgId },
    select: { id: true },
  });
  if (!jobRole) {
    throw validationError(
      "jobRoleId",
      "INVALID",
      "Job role was not found in this organization.",
    );
  }
  if (input.supervisorId) {
    const supervisor = await tx.user_account.findFirst({
      where: { id: input.supervisorId, org_id: actor.orgId },
      select: { id: true },
    });
    if (!supervisor) {
      throw validationError(
        "supervisorId",
        "INVALID",
        "Supervisor was not found in this organization.",
      );
    }
  }
}

export async function listPlacements(
  db: AnyDb,
  actor: Actor,
  query: PlacementListQuery,
): Promise<SetupPage<PlacementDto>> {
  const limit = query.limit ?? DEFAULT_LIMIT;
  const cursorId = query.cursor ? decodeCursor(query.cursor) : null;
  const date = query.date ? parseDateOnly(query.date) : null;
  const rows = await db.placement.findMany({
    where: {
      org_id: actor.orgId,
      voided_at: null,
      ...(query.projectId ? { project_id: query.projectId } : {}),
      ...(query.employeeId ? { employee_id: query.employeeId } : {}),
      ...(date
        ? {
            start_date: { lte: date },
            OR: [{ end_date: null }, { end_date: { gte: date } }],
          }
        : {}),
      ...(cursorId ? { id: { gt: cursorId } } : {}),
    },
    orderBy: { id: "asc" },
    take: limit + 1,
  });
  const page = paginateRows(rows, limit);
  return { data: page.rows.map(toPlacementDto), meta: page.meta };
}

export async function createPlacement(
  tx: DbClient,
  actor: Actor,
  input: PlacementCreateInput,
  context: { requestId: string },
): Promise<PlacementDto> {
  requireCapability(actor, "admin.org");
  await validatePlacementReferences(tx, actor, input);
  const startDate = parseDateOnly(input.startDate);
  const endDate = input.endDate ? parseDateOnly(input.endDate) : null;
  const overlap = await findOverlappingPlacement(tx, actor, {
    employeeId: input.employeeId,
    startDate,
    endDate,
  });
  if (overlap) {
    throw placementOverlapError(overlap.id);
  }

  try {
    const created = await tx.placement.create({
      data: {
        org_id: actor.orgId,
        employee_id: input.employeeId,
        project_id: input.projectId,
        job_role_id: input.jobRoleId,
        supervisor_id: input.supervisorId ?? null,
        start_date: startDate,
        end_date: endDate,
        end_reason: nullableText(input.endReason),
        bill_rate_paise:
          input.billRatePaise !== undefined
            ? BigInt(input.billRatePaise)
            : null,
        cost_rate_paise:
          input.costRatePaise !== undefined
            ? BigInt(input.costRatePaise)
            : null,
        night_allowance_paise:
          input.nightAllowancePaise !== undefined
            ? BigInt(input.nightAllowancePaise)
            : null,
        other_allowance_paise:
          input.otherAllowancePaise !== undefined
            ? BigInt(input.otherAllowancePaise)
            : null,
        default_night_shift: input.defaultNightShift ?? false,
        weekly_off_days: input.weeklyOffDays ?? [],
        version: 1,
      },
    });
    await writeAuditLog(tx, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "placement.create",
      entityType: "placement",
      entityId: created.id,
      result: "ALLOW",
      metadata: {
        employeeId: created.employee_id,
        projectId: created.project_id,
        jobRoleId: created.job_role_id,
        startDate: input.startDate,
        endDate: input.endDate ?? null,
        version: created.version,
      },
      requestId: context.requestId,
    });
    return toPlacementDto(created);
  } catch (error) {
    if (isExclusionConstraintError(error)) {
      const conflicting = await findOverlappingPlacement(tx, actor, {
        employeeId: input.employeeId,
        startDate,
        endDate,
      });
      throw placementOverlapError(conflicting?.id ?? "unknown");
    }
    throw error;
  }
}

export async function updatePlacement(
  tx: DbClient,
  actor: Actor,
  id: string,
  input: PlacementUpdateInput,
  context: { requestId: string },
): Promise<PlacementDto> {
  requireCapability(actor, "admin.org");
  const existing = await tx.placement.findFirst({
    where: { id, org_id: actor.orgId, voided_at: null },
  });
  if (!existing) {
    throw new DomainError("NOT_FOUND", "Placement was not found.");
  }
  if (existing.version !== input.version) {
    throw versionConflict("Placement", existing.version);
  }

  await validatePlacementReferences(tx, actor, input);
  const startDate = parseDateOnly(input.startDate);
  const endDate = input.endDate ? parseDateOnly(input.endDate) : null;

  const orphanedAttendance = await tx.attendance_day.findFirst({
    where: {
      placement_id: id,
      OR: [
        { employee_id: { not: input.employeeId } },
        { work_date: { lt: startDate } },
        ...(endDate ? [{ work_date: { gt: endDate } }] : []),
      ],
    },
    select: { id: true },
  });
  if (orphanedAttendance) {
    throw orphanAttendanceError(orphanedAttendance.id);
  }

  const overlap = await findOverlappingPlacement(tx, actor, {
    employeeId: input.employeeId,
    startDate,
    endDate,
    excludeId: id,
  });
  if (overlap) {
    throw placementOverlapError(overlap.id);
  }

  let updatedCount = 0;
  try {
    const result = await tx.placement.updateMany({
      where: { id, org_id: actor.orgId, version: input.version },
      data: {
        employee_id: input.employeeId,
        project_id: input.projectId,
        job_role_id: input.jobRoleId,
        supervisor_id: input.supervisorId ?? null,
        start_date: startDate,
        end_date: endDate,
        end_reason: nullableText(input.endReason),
        bill_rate_paise:
          input.billRatePaise !== undefined
            ? BigInt(input.billRatePaise)
            : null,
        cost_rate_paise:
          input.costRatePaise !== undefined
            ? BigInt(input.costRatePaise)
            : null,
        night_allowance_paise:
          input.nightAllowancePaise !== undefined
            ? BigInt(input.nightAllowancePaise)
            : null,
        other_allowance_paise:
          input.otherAllowancePaise !== undefined
            ? BigInt(input.otherAllowancePaise)
            : null,
        default_night_shift: input.defaultNightShift ?? false,
        weekly_off_days: input.weeklyOffDays ?? [],
        version: { increment: 1 },
      },
    });
    updatedCount = result.count;
  } catch (error) {
    if (isExclusionConstraintError(error)) {
      const conflicting = await findOverlappingPlacement(tx, actor, {
        employeeId: input.employeeId,
        startDate,
        endDate,
        excludeId: id,
      });
      throw placementOverlapError(conflicting?.id ?? "unknown");
    }
    if (isOrphanAttendanceConstraintError(error)) {
      throw orphanAttendanceError();
    }
    throw error;
  }

  if (updatedCount !== 1) {
    const current = await tx.placement.findFirst({
      where: { id, org_id: actor.orgId },
      select: { version: true },
    });
    if (!current) {
      throw new DomainError("NOT_FOUND", "Placement was not found.");
    }
    throw versionConflict("Placement", current.version);
  }

  const updated = await tx.placement.findUniqueOrThrow({ where: { id } });
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "placement.update",
    entityType: "placement",
    entityId: id,
    result: "ALLOW",
    metadata: {
      previousVersion: input.version,
      version: updated.version,
      employeeId: updated.employee_id,
      projectId: updated.project_id,
      startDate: input.startDate,
      endDate: input.endDate ?? null,
    },
    requestId: context.requestId,
  });
  return toPlacementDto(updated);
}

export async function listHolidays(
  db: AnyDb,
  actor: Actor,
  query: ListSetupQuery,
): Promise<SetupPage<HolidayDto>> {
  const limit = query.limit ?? DEFAULT_LIMIT;
  const cursorId = query.cursor ? decodeCursor(query.cursor) : null;
  const rows = await db.holiday.findMany({
    where: {
      org_id: actor.orgId,
      ...(cursorId ? { id: { gt: cursorId } } : {}),
    },
    orderBy: { id: "asc" },
    take: limit + 1,
  });
  const page = paginateRows(rows, limit);
  return { data: page.rows.map(toHolidayDto), meta: page.meta };
}

export async function createHoliday(
  tx: DbClient,
  actor: Actor,
  input: HolidayCreateInput,
  context: { requestId: string },
): Promise<HolidayDto> {
  requireCapability(actor, "admin.org");
  let projectId: string | null = null;
  if (input.projectId) {
    const project = await tx.project.findFirst({
      where: { id: input.projectId, org_id: actor.orgId },
      select: { id: true },
    });
    if (!project) {
      throw validationError(
        "projectId",
        "INVALID",
        "Project was not found in this organization.",
      );
    }
    projectId = project.id;
  }
  const holidayDate = parseDateOnly(input.date);
  const duplicate = await tx.holiday.findFirst({
    where: {
      org_id: actor.orgId,
      project_id: projectId,
      holiday_date: holidayDate,
    },
    select: { id: true },
  });
  if (duplicate) {
    throw new DomainError("DUPLICATE", "A holiday already exists for this date.", {
      fields: [
        {
          path: "date",
          code: "DUPLICATE",
          message: "A holiday already exists for this date.",
        },
      ],
    });
  }

  try {
    const created = await tx.holiday.create({
      data: {
        org_id: actor.orgId,
        project_id: projectId,
        holiday_date: holidayDate,
        name: input.name,
        paid: input.paid,
        billable: input.billable,
      },
    });
    await writeAuditLog(tx, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "holiday.create",
      entityType: "holiday",
      entityId: created.id,
      result: "ALLOW",
      metadata: {
        projectId: created.project_id,
        date: input.date,
        paid: created.paid,
        billable: created.billable,
      },
      requestId: context.requestId,
    });
    return toHolidayDto(created);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new DomainError(
        "DUPLICATE",
        "A holiday already exists for this date.",
        {
          fields: [
            {
              path: "date",
              code: "DUPLICATE",
              message: "A holiday already exists for this date.",
            },
          ],
        },
      );
    }
    throw error;
  }
}
