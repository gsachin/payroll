import type { Prisma } from "../../../generated/prisma-target/client";
import { requireCapability } from "../identity/capabilities";
import { consumeStepUpGrant } from "../identity/stepUpService";
import {
  generateOpaqueToken,
  hashOpaqueToken,
  PASSWORD_RESET_TTL_MS,
} from "../identity/tokens";
import { acquireRecoveryLock } from "../payroll/advanceService";
import type { Actor } from "../../platform/auth";
import { writeAuditLog } from "../../platform/audit";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError, type FieldError } from "../../platform/errors";
import { encryptPii, last4 } from "../../platform/piiCrypto";
import type {
  ArchivePersonInput,
  ListPeopleQuery,
  PersonCreateInput,
  PersonUpdateInput,
} from "./peopleSchemas";
import {
  PERSON_ROLES,
  PERSON_STATUSES,
} from "./peopleSchemas";
import type { ExitReq } from "./settlementSchemas";
import {
  createSettlementForExit,
  type SettlementDto,
} from "./settlementService";

type AnyDb = DbClient | TargetPrismaClient;
type PersonRole = (typeof PERSON_ROLES)[number];
type PersonStatus = (typeof PERSON_STATUSES)[number];

export type PersonDto = {
  readonly id: string;
  readonly fullName: string;
  readonly role: PersonRole;
  readonly email?: string;
  readonly mobile?: string;
  readonly status: PersonStatus;
  readonly joinedOn?: string;
  readonly exitedOn?: string;
  readonly bankLast4?: string;
  readonly idLast4?: string;
  readonly version: number;
};

export type PeoplePage = {
  readonly data: PersonDto[];
  readonly meta: {
    readonly hasMore: boolean;
    readonly nextCursor?: string;
  };
};

type UserRow = {
  id: string;
  role: string;
  full_name: string;
  email: string | null;
  mobile: string | null;
  status: string;
  joined_on: Date | null;
  exited_on: Date | null;
  bank_last4: string | null;
  id_last4: string | null;
  version: number;
};

type ServiceContext = {
  readonly requestId: string;
  readonly now?: Date;
};

const PERSON_SELECT: Prisma.user_accountSelect = {
  id: true,
  role: true,
  full_name: true,
  email: true,
  mobile: true,
  status: true,
  joined_on: true,
  exited_on: true,
  bank_last4: true,
  id_last4: true,
  version: true,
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

function versionConflict(currentVersion: number): DomainError {
  return new DomainError(
    "VERSION_CONFLICT",
    "Person was modified by another request.",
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

function formatDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function toPersonDto(row: UserRow): PersonDto {
  const role = PERSON_ROLES.includes(row.role as PersonRole)
    ? (row.role as PersonRole)
    : "EMPLOYEE";
  const status = PERSON_STATUSES.includes(row.status as PersonStatus)
    ? (row.status as PersonStatus)
    : "INACTIVE";
  const dto: Record<string, unknown> = {
    id: row.id,
    fullName: row.full_name,
    role,
    status,
    version: row.version,
  };
  if (row.email !== null) dto.email = row.email;
  if (row.mobile !== null) dto.mobile = row.mobile;
  if (row.joined_on !== null) dto.joinedOn = formatDateOnly(row.joined_on);
  if (row.exited_on !== null) dto.exitedOn = formatDateOnly(row.exited_on);
  if (row.bank_last4 !== null) dto.bankLast4 = row.bank_last4;
  if (row.id_last4 !== null) dto.idLast4 = row.id_last4;
  return dto as unknown as PersonDto;
}

async function audit(
  db: AnyDb,
  input: Parameters<typeof writeAuditLog>[1],
) {
  return writeAuditLog(db as DbClient, input);
}

async function findDuplicate(
  db: AnyDb,
  orgId: string,
  email: string | undefined,
  mobile: string | undefined,
  excludeId?: string,
): Promise<FieldError[]> {
  const conditions: Prisma.user_accountWhereInput[] = [];
  if (email !== undefined) {
    conditions.push({ email: { equals: email, mode: "insensitive" } });
  }
  if (mobile !== undefined) {
    conditions.push({ mobile });
  }
  if (conditions.length === 0) {
    return [];
  }
  const client = db as TargetPrismaClient;
  const existing = await client.user_account.findFirst({
    where: {
      org_id: orgId,
      status: { not: "ARCHIVED" },
      ...(excludeId ? { id: { not: excludeId } } : {}),
      OR: conditions,
    },
    select: { id: true, email: true, mobile: true },
  });
  if (!existing) {
    return [];
  }
  const fields: FieldError[] = [];
  if (
    email !== undefined &&
    existing.email !== null &&
    existing.email.toLowerCase() === email.toLowerCase()
  ) {
    fields.push({
      path: "email",
      code: "DUPLICATE",
      message: "An active person with this email already exists.",
    });
  }
  if (mobile !== undefined && existing.mobile === mobile) {
    fields.push({
      path: "mobile",
      code: "DUPLICATE",
      message: "An active person with this mobile already exists.",
    });
  }
  if (fields.length === 0) {
    fields.push({
      path: "email",
      code: "DUPLICATE",
      message: "An active person with this email or mobile already exists.",
    });
  }
  return fields;
}

async function requireTarget(
  tx: DbClient,
  actor: Actor,
  id: string,
): Promise<UserRow> {
  const target = await tx.user_account.findFirst({
    where: { id, org_id: actor.orgId },
    select: {
      ...PERSON_SELECT,
      bank_account_no_enc: true,
      id_number_enc: true,
    },
  });
  if (!target) {
    throw new DomainError("NOT_FOUND", "Person was not found.");
  }
  return target;
}

async function consumePersonStepUp(
  tx: DbClient,
  rootPrisma: TargetPrismaClient,
  actor: Actor,
  sessionId: string | null,
  grantToken: string | null,
  action: "updatePerson" | "deleteTestPerson" | "archivePerson" | "exitPerson",
  resourceId: string,
  context: ServiceContext,
  auditAction: string,
): Promise<void> {
  if (!sessionId) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  if (!grantToken) {
    await audit(rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: auditAction,
      entityType: "user_account",
      entityId: resourceId,
      result: "DENY",
      metadata: { reason: "step_up_required" },
      requestId: context.requestId,
    });
    throw new DomainError(
      "STEP_UP_REQUIRED",
      "A valid X-Step-Up-Grant header is required.",
    );
  }
  const now = context.now ?? new Date();
  await consumeStepUpGrant(tx, {
    sessionId,
    grant: grantToken,
    action,
    resourceId,
    orgId: actor.orgId,
    actorId: actor.id,
    requestId: context.requestId,
    now,
    onDeny: async (reason) => {
      await audit(rootPrisma, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "stepUp.grant.consume",
        entityType: "step_up_grant",
        entityId: null,
        result: "DENY",
        metadata: {
          grantAction: action,
          resourceId,
          reason,
        },
        requestId: context.requestId,
      });
    },
  });
}

async function userHasHistory(
  db: AnyDb,
  userId: string,
): Promise<boolean> {
  const rows = await db.$queryRaw<Array<{ has_history: boolean }>>`
    SELECT (
      EXISTS (SELECT 1 FROM file_object WHERE uploaded_by = ${userId}::uuid)
      OR EXISTS (
        SELECT 1 FROM placement
        WHERE employee_id = ${userId}::uuid OR supervisor_id = ${userId}::uuid
      )
      OR EXISTS (
        SELECT 1 FROM request
        WHERE requester_id = ${userId}::uuid
          OR subject_employee_id = ${userId}::uuid
          OR assigned_to_id = ${userId}::uuid
      )
      OR EXISTS (SELECT 1 FROM request_event WHERE actor_id = ${userId}::uuid)
      OR EXISTS (SELECT 1 FROM request_message WHERE author_id = ${userId}::uuid)
      OR EXISTS (
        SELECT 1 FROM attendance_day
        WHERE employee_id = ${userId}::uuid OR marked_by_id = ${userId}::uuid
      )
      OR EXISTS (SELECT 1 FROM attendance_change WHERE actor_id = ${userId}::uuid)
      OR EXISTS (SELECT 1 FROM timesheet_week WHERE employee_id = ${userId}::uuid)
      OR EXISTS (
        SELECT 1 FROM leave_ledger_entry
        WHERE employee_id = ${userId}::uuid OR created_by = ${userId}::uuid
      )
      OR EXISTS (SELECT 1 FROM expense_claim WHERE employee_id = ${userId}::uuid)
      OR EXISTS (
        SELECT 1 FROM expense_recovery
        WHERE employee_id = ${userId}::uuid OR approved_by = ${userId}::uuid
      )
      OR EXISTS (
        SELECT 1 FROM profile_change_detail WHERE applied_by = ${userId}::uuid
      )
      OR EXISTS (SELECT 1 FROM policy_config WHERE created_by = ${userId}::uuid)
      OR EXISTS (SELECT 1 FROM pay_run WHERE locked_by = ${userId}::uuid)
      OR EXISTS (
        SELECT 1 FROM pay_line
        WHERE employee_id = ${userId}::uuid OR paid_by = ${userId}::uuid
      )
      OR EXISTS (
        SELECT 1 FROM pay_adjustment
        WHERE employee_id = ${userId}::uuid OR created_by = ${userId}::uuid
      )
      OR EXISTS (SELECT 1 FROM settlement WHERE employee_id = ${userId}::uuid)
      OR EXISTS (
        SELECT 1 FROM advance
        WHERE employee_id = ${userId}::uuid OR created_by = ${userId}::uuid
      )
      OR EXISTS (
        SELECT 1 FROM advance_ledger_entry
        WHERE employee_id = ${userId}::uuid OR created_by = ${userId}::uuid
      )
      OR EXISTS (
        SELECT 1 FROM invoice_payment WHERE recorded_by = ${userId}::uuid
      )
      OR EXISTS (SELECT 1 FROM activity_event WHERE actor_id = ${userId}::uuid)
      OR EXISTS (SELECT 1 FROM activity_comment WHERE author_id = ${userId}::uuid)
      OR EXISTS (SELECT 1 FROM notification WHERE user_id = ${userId}::uuid)
      OR EXISTS (SELECT 1 FROM import_batch WHERE created_by = ${userId}::uuid)
      OR EXISTS (
        SELECT 1 FROM security_audit_log WHERE actor_id = ${userId}::uuid
      )
    ) AS has_history
  `;
  return rows[0]?.has_history === true;
}

export async function listPeople(
  db: AnyDb,
  actor: Actor,
  query: ListPeopleQuery,
  context: ServiceContext,
): Promise<PeoplePage> {
  requireCapability(actor, "people.view");
  if (actor.role === "EMPLOYEE") {
    throw new DomainError(
      "FORBIDDEN",
      "You do not have permission to perform this action.",
    );
  }
  const limit = query.limit ?? DEFAULT_LIMIT;
  const cursorId = query.cursor ? decodeCursor(query.cursor) : null;
  const q = query.q?.trim();
  const where: Prisma.user_accountWhereInput = {
    org_id: actor.orgId,
    ...(query.status ? { status: query.status } : {}),
    ...(query.role ? { role: query.role } : {}),
    ...(cursorId ? { id: { gt: cursorId } } : {}),
    ...(q
      ? {
          OR: [
            { full_name: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
            { mobile: { contains: q } },
            { employee_code: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const client = db as TargetPrismaClient;
  const rows = await client.user_account.findMany({
    where,
    orderBy: { id: "asc" },
    take: limit + 1,
    select: PERSON_SELECT,
  });
  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const last = pageRows[pageRows.length - 1];
  const data = pageRows.map(toPersonDto);
  const meta = {
    hasMore,
    ...(hasMore && last ? { nextCursor: encodeCursor(last.id) } : {}),
  };
  await audit(db, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "people.list",
    entityType: "user_account",
    entityId: null,
    result: "ALLOW",
    metadata: {
      filters: {
        status: query.status ?? null,
        role: query.role ?? null,
        hasQuery: q !== undefined && q.length > 0,
        limit,
      },
      count: data.length,
    },
    requestId: context.requestId,
  });
  return { data, meta };
}

export async function createPerson(
  tx: DbClient,
  actor: Actor,
  input: PersonCreateInput,
  context: ServiceContext,
): Promise<PersonDto> {
  requireCapability(actor, "admin.org");
  const duplicateFields = await findDuplicate(
    tx,
    actor.orgId,
    input.email,
    input.mobile,
  );
  if (duplicateFields.length > 0) {
    throw new DomainError(
      "DUPLICATE",
      "An active person with this email or mobile already exists.",
      { fields: duplicateFields },
    );
  }
  const now = context.now ?? new Date();
  const inviteToken = generateOpaqueToken();
  const inviteHash = hashOpaqueToken(inviteToken);
  const inviteExpiresAt = new Date(now.getTime() + PASSWORD_RESET_TTL_MS);
  const bankAccountNameEnc =
    input.bankAccountName !== undefined
      ? encryptPii(input.bankAccountName)
      : null;
  const bankAccountNoEnc =
    input.bankAccountNumber !== undefined
      ? encryptPii(input.bankAccountNumber)
      : null;
  const bankIfscEnc =
    input.bankIfsc !== undefined ? encryptPii(input.bankIfsc) : null;
  const idNumberEnc =
    input.idNumber !== undefined ? encryptPii(input.idNumber) : null;

  let created: UserRow;
  try {
    created = await tx.user_account.create({
      data: {
        org_id: actor.orgId,
        role: input.role,
        full_name: input.fullName,
        email: input.email ?? null,
        mobile: input.mobile ?? null,
        password_hash: null,
        status: "ACTIVE",
        joined_on: new Date(`${input.joinedOn}T00:00:00.000Z`),
        exited_on: null,
        employee_code: null,
        bank_account_name_enc: bankAccountNameEnc,
        bank_account_no_enc: bankAccountNoEnc,
        bank_ifsc_enc: bankIfscEnc,
        bank_last4:
          input.bankAccountNumber !== undefined
            ? last4(input.bankAccountNumber)
            : null,
        id_number_enc: idNumberEnc,
        id_last4:
          input.idNumber !== undefined ? last4(input.idNumber) : null,
        address: input.address ?? null,
        version: 1,
      },
      select: PERSON_SELECT,
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new DomainError(
        "DUPLICATE",
        "An active person with this email or mobile already exists.",
        {
          fields: [
            {
              path: "email",
              code: "DUPLICATE",
              message: "An active person with this email or mobile already exists.",
            },
          ],
        },
      );
    }
    throw error;
  }

  await tx.$executeRaw`
    INSERT INTO user_scope (user_id, scope_type, scope_id)
    VALUES (${created.id}::uuid, 'ORG', NULL)
  `;
  await tx.password_reset_token.create({
    data: {
      token_hash: inviteHash,
      user_id: created.id,
      expires_at: inviteExpiresAt,
      used_at: null,
    },
  });
  await audit(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "people.create",
    entityType: "user_account",
    entityId: created.id,
    result: "ALLOW",
    metadata: {
      role: created.role,
      status: created.status,
      version: created.version,
      bankDetailsProvided: input.bankAccountNumber !== undefined,
      identityDetailsProvided: input.idNumber !== undefined,
    },
    requestId: context.requestId,
  });
  return toPersonDto(created);
}

export async function getPerson(
  db: AnyDb,
  actor: Actor,
  id: string,
  context: ServiceContext,
): Promise<PersonDto> {
  requireCapability(actor, "people.view");
  if (actor.role === "EMPLOYEE" && actor.id !== id) {
    throw new DomainError(
      "FORBIDDEN",
      "You do not have permission to perform this action.",
    );
  }
  const client = db as TargetPrismaClient;
  const row = await client.user_account.findFirst({
    where: { id, org_id: actor.orgId },
    select: PERSON_SELECT,
  });
  if (!row) {
    await audit(db, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "people.get",
      entityType: "user_account",
      entityId: id,
      result: "DENY",
      metadata: { reason: "not_found" },
      requestId: context.requestId,
    });
    throw new DomainError("NOT_FOUND", "Person was not found.");
  }
  await audit(db, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "people.get",
    entityType: "user_account",
    entityId: row.id,
    result: "ALLOW",
    metadata: { masked: true },
    requestId: context.requestId,
  });
  return toPersonDto(row);
}

export async function updatePerson(
  tx: DbClient,
  rootPrisma: TargetPrismaClient,
  actor: Actor,
  sessionId: string | null,
  id: string,
  grantToken: string | null,
  input: PersonUpdateInput,
  context: ServiceContext,
): Promise<PersonDto> {
  requireCapability(actor, "admin.org");
  let target: UserRow;
  try {
    target = await requireTarget(tx, actor, id);
  } catch (error) {
    if (error instanceof DomainError && error.code === "NOT_FOUND") {
      await audit(rootPrisma, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "people.update",
        entityType: "user_account",
        entityId: id,
        result: "DENY",
        metadata: { reason: "not_found" },
        requestId: context.requestId,
      });
    }
    throw error;
  }
  await consumePersonStepUp(
    tx,
    rootPrisma,
    actor,
    sessionId,
    grantToken,
    "updatePerson",
    id,
    context,
    "people.update",
  );
  if (target.version !== input.version) {
    throw versionConflict(target.version);
  }
  const duplicateFields = await findDuplicate(
    tx,
    actor.orgId,
    input.email,
    input.mobile,
    id,
  );
  if (duplicateFields.length > 0) {
    throw new DomainError(
      "DUPLICATE",
      "An active person with this email or mobile already exists.",
      { fields: duplicateFields },
    );
  }

  const data: Prisma.user_accountUpdateManyMutationInput = {
    version: { increment: 1 },
  };
  if (input.fullName !== undefined) data.full_name = input.fullName;
  if (input.role !== undefined) data.role = input.role;
  if (input.email !== undefined) data.email = input.email;
  if (input.mobile !== undefined) data.mobile = input.mobile;

  let updatedCount: { count: number };
  try {
    updatedCount = await tx.user_account.updateMany({
      where: { id, org_id: actor.orgId, version: input.version },
      data,
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new DomainError(
        "DUPLICATE",
        "An active person with this email or mobile already exists.",
        {
          fields: [
            {
              path: "email",
              code: "DUPLICATE",
              message: "An active person with this email or mobile already exists.",
            },
          ],
        },
      );
    }
    throw error;
  }
  if (updatedCount.count !== 1) {
    const current = await tx.user_account.findFirst({
      where: { id, org_id: actor.orgId },
      select: { version: true },
    });
    if (!current) {
      throw new DomainError("NOT_FOUND", "Person was not found.");
    }
    throw versionConflict(current.version);
  }
  const updated = await tx.user_account.findUniqueOrThrow({
    where: { id },
    select: PERSON_SELECT,
  });
  await audit(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "people.update",
    entityType: "user_account",
    entityId: id,
    result: "ALLOW",
    metadata: {
      fields: Object.keys(input).filter((key) => key !== "version"),
      version: updated.version,
    },
    requestId: context.requestId,
  });
  return toPersonDto(updated);
}

export async function deleteTestPerson(
  tx: DbClient,
  rootPrisma: TargetPrismaClient,
  actor: Actor,
  sessionId: string | null,
  id: string,
  grantToken: string | null,
  context: ServiceContext,
): Promise<{ ok: true }> {
  requireCapability(actor, "admin.org");
  let target: UserRow;
  try {
    target = await requireTarget(tx, actor, id);
  } catch (error) {
    if (error instanceof DomainError && error.code === "NOT_FOUND") {
      await audit(rootPrisma, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "people.delete",
        entityType: "user_account",
        entityId: id,
        result: "DENY",
        metadata: { reason: "not_found" },
        requestId: context.requestId,
      });
    }
    throw error;
  }
  await consumePersonStepUp(
    tx,
    rootPrisma,
    actor,
    sessionId,
    grantToken,
    "deleteTestPerson",
    target.id,
    context,
    "people.delete",
  );

  const history = await userHasHistory(tx, target.id);
  if (history) {
    await audit(rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "people.delete",
      entityType: "user_account",
      entityId: target.id,
      result: "DENY",
      metadata: { reason: "has_history" },
      requestId: context.requestId,
    });
    throw new DomainError(
      "HAS_HISTORY",
      "This person has history and cannot be deleted; archive instead.",
      { status: 409 },
    );
  }

  await tx.$executeRaw`
    DELETE FROM push_token
    WHERE session_id IN (SELECT id FROM device_session WHERE user_id = ${target.id}::uuid)
  `;
  await tx.$executeRaw`
    DELETE FROM step_up_grant
    WHERE session_id IN (SELECT id FROM device_session WHERE user_id = ${target.id}::uuid)
  `;
  await tx.$executeRaw`
    DELETE FROM step_up_challenge
    WHERE session_id IN (SELECT id FROM device_session WHERE user_id = ${target.id}::uuid)
  `;
  await tx.$executeRaw`
    DELETE FROM device_key
    WHERE session_id IN (SELECT id FROM device_session WHERE user_id = ${target.id}::uuid)
  `;
  await tx.device_session.deleteMany({ where: { user_id: target.id } });
  await tx.step_up_credential.deleteMany({ where: { user_id: target.id } });
  await tx.user_preference.deleteMany({ where: { user_id: target.id } });
  await tx.password_reset_token.deleteMany({ where: { user_id: target.id } });
  await tx.$executeRaw`
    DELETE FROM user_scope WHERE user_id = ${target.id}::uuid
  `;
  const deleted = await tx.user_account.deleteMany({
    where: { id: target.id, org_id: actor.orgId },
  });
  if (deleted.count !== 1) {
    throw new DomainError("NOT_FOUND", "Person was not found.");
  }
  await audit(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "people.delete",
    entityType: "user_account",
    entityId: target.id,
    result: "ALLOW",
    metadata: { hardDeleted: true },
    requestId: context.requestId,
  });
  return { ok: true };
}

export async function archivePerson(
  tx: DbClient,
  rootPrisma: TargetPrismaClient,
  actor: Actor,
  sessionId: string | null,
  id: string,
  grantToken: string | null,
  input: ArchivePersonInput,
  context: ServiceContext,
): Promise<PersonDto> {
  requireCapability(actor, "admin.org");
  let target: UserRow;
  try {
    target = await requireTarget(tx, actor, id);
  } catch (error) {
    if (error instanceof DomainError && error.code === "NOT_FOUND") {
      await audit(rootPrisma, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "people.archive",
        entityType: "user_account",
        entityId: id,
        result: "DENY",
        metadata: { reason: "not_found" },
        requestId: context.requestId,
      });
    }
    throw error;
  }
  await consumePersonStepUp(
    tx,
    rootPrisma,
    actor,
    sessionId,
    grantToken,
    "archivePerson",
    target.id,
    context,
    "people.archive",
  );
  if (target.version !== input.version) {
    throw versionConflict(target.version);
  }
  const now = context.now ?? new Date();
  let updated: UserRow = target;
  if (target.status !== "ARCHIVED") {
    const result = await tx.user_account.updateMany({
      where: {
        id: target.id,
        org_id: actor.orgId,
        version: input.version,
        status: { not: "ARCHIVED" },
      },
      data: { status: "ARCHIVED", version: { increment: 1 } },
    });
    if (result.count !== 1) {
      const current = await tx.user_account.findFirst({
        where: { id: target.id, org_id: actor.orgId },
        select: { version: true },
      });
      if (!current) {
        throw new DomainError("NOT_FOUND", "Person was not found.");
      }
      throw versionConflict(current.version);
    }
    updated = await tx.user_account.findUniqueOrThrow({
      where: { id: target.id },
      select: PERSON_SELECT,
    });
  }

  const revoked = await tx.device_session.updateMany({
    where: { user_id: target.id, revoked_at: null },
    data: { revoked_at: now },
  });
  const sessions = await tx.device_session.findMany({
    where: { user_id: target.id },
    select: { id: true },
  });
  const sessionIds = sessions.map((session) => session.id);
  if (sessionIds.length > 0) {
    await tx.step_up_grant.updateMany({
      where: { session_id: { in: sessionIds }, consumed_at: null },
      data: { consumed_at: now },
    });
    await tx.step_up_challenge.updateMany({
      where: { session_id: { in: sessionIds }, used_at: null },
      data: { used_at: now },
    });
    await tx.device_key.updateMany({
      where: { session_id: { in: sessionIds }, revoked_at: null },
      data: { revoked_at: now },
    });
  }
  await audit(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "people.archive",
    entityType: "user_account",
    entityId: target.id,
    result: "ALLOW",
    metadata: {
      reason: input.reason,
      version: updated.version,
      revokedSessions: revoked.count,
    },
    requestId: context.requestId,
  });
  return toPersonDto(updated);
}

/**
 * PPL-04 "exit and final settlement" (T33): the person's placements end on
 * their last working date, `exited_on` blocks any login after that date, and
 * every day up to it is claimed exactly once into a settlement — so a later
 * pay run can never pay those days again. The grant is consumed only after
 * every check passes; nothing is written when a check refuses.
 */
export async function exitPerson(
  tx: DbClient,
  rootPrisma: TargetPrismaClient,
  actor: Actor,
  sessionId: string | null,
  id: string,
  grantToken: string | null,
  input: ExitReq,
  context: ServiceContext,
): Promise<SettlementDto> {
  requireCapability(actor, "settlement.exit");
  let target: UserRow;
  try {
    target = await requireTarget(tx, actor, id);
  } catch (error) {
    if (error instanceof DomainError && error.code === "NOT_FOUND") {
      await audit(rootPrisma, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "people.exit",
        entityType: "user_account",
        entityId: id,
        result: "DENY",
        metadata: { reason: "not_found" },
        requestId: context.requestId,
      });
    }
    throw error;
  }

  if (target.exited_on) {
    throw new DomainError(
      "CONFLICT",
      "This person has already been exited.",
    );
  }

  const lastWorkingDate = new Date(`${input.lastWorkingDate}T00:00:00.000Z`);
  const placements = await tx.placement.findMany({
    where: { employee_id: target.id, org_id: actor.orgId, voided_at: null },
    select: { id: true, start_date: true, end_date: true },
    orderBy: { start_date: "asc" },
  });
  const latestStart = placements.reduce<Date | null>(
    (latest, placement) =>
      !latest || placement.start_date > latest ? placement.start_date : latest,
    null,
  );
  if (latestStart && lastWorkingDate.getTime() < latestStart.getTime()) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "lastWorkingDate must not be before this person's placements start.",
      {
        fields: [
          {
            path: "lastWorkingDate",
            code: "invalid",
            message: `lastWorkingDate must not be before ${formatDateOnly(latestStart)}.`,
          },
        ],
      },
    );
  }

  // T33-02: nobody may leave on a date the roster still marks work for.
  const laterDay = await tx.attendance_day.findFirst({
    where: {
      org_id: actor.orgId,
      employee_id: target.id,
      work_date: { gt: lastWorkingDate },
    },
    select: { work_date: true },
    orderBy: { work_date: "asc" },
  });
  if (laterDay) {
    const markedOn = formatDateOnly(laterDay.work_date);
    await audit(rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "people.exit",
      entityType: "user_account",
      entityId: target.id,
      result: "DENY",
      metadata: {
        reason: "attendance_after_last_working_date",
        lastWorkingDate: input.lastWorkingDate,
        markedOn,
      },
      requestId: context.requestId,
    });
    throw new DomainError(
      "CONFLICT",
      `Attendance is marked on ${markedOn}, after the last working date. Void those marks or choose a later last working date.`,
    );
  }

  // T33-01: a draft run already holding these days must be voided first, so
  // the settlement and the run can never both claim a day.
  const draftClaim = await tx.pay_line_item.findFirst({
    where: {
      voided_at: null,
      attendance_day: { employee_id: target.id },
      pay_line: { pay_run: { org_id: actor.orgId, status: "DRAFT" } },
    },
    select: { id: true },
  });
  if (draftClaim) {
    await audit(rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "people.exit",
      entityType: "user_account",
      entityId: target.id,
      result: "DENY",
      metadata: { reason: "claimed_by_draft_pay_run" },
      requestId: context.requestId,
    });
    throw new DomainError(
      "CONFLICT",
      "This person's days are claimed by a draft pay run. Void the draft run before exiting.",
    );
  }

  await consumePersonStepUp(
    tx,
    rootPrisma,
    actor,
    sessionId,
    grantToken,
    "exitPerson",
    target.id,
    context,
    "people.exit",
  );

  // Same lock order as draftPayRun: the recovery lock is always taken last.
  await acquireRecoveryLock(tx, actor.orgId);

  await tx.user_account.updateMany({
    where: { id: target.id, org_id: actor.orgId, exited_on: null },
    data: { exited_on: lastWorkingDate, version: { increment: 1 } },
  });
  for (const placement of placements) {
    if (
      placement.end_date &&
      placement.end_date.getTime() <= lastWorkingDate.getTime()
    ) {
      continue;
    }
    await tx.placement.updateMany({
      where: {
        id: placement.id,
        OR: [{ end_date: null }, { end_date: { gt: lastWorkingDate } }],
      },
      data: {
        end_date: lastWorkingDate,
        end_reason: input.reason,
        version: { increment: 1 },
      },
    });
  }

  const settlement = await createSettlementForExit(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    requestId: context.requestId,
    employeeId: target.id,
    lastWorkingDate: input.lastWorkingDate,
    reason: input.reason,
    ...(input.note ? { note: input.note } : {}),
  });

  await audit(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "people.exit",
    entityType: "user_account",
    entityId: target.id,
    result: "ALLOW",
    metadata: {
      lastWorkingDate: input.lastWorkingDate,
      reason: input.reason,
      settlementId: settlement.id,
    },
    requestId: context.requestId,
  });
  return settlement;
}
