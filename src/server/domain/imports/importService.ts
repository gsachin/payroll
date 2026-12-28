import type { z } from "zod";

import type { Prisma } from "../../../generated/prisma-target/client";
import type { Actor } from "../../platform/auth";
import { writeAuditLog } from "../../platform/audit";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError, type FieldError } from "../../platform/errors";
import { decryptPii, encryptPii, last4 } from "../../platform/piiCrypto";
import { hasCapability } from "../identity/capabilities";
import {
  ALLOWED_UPLOAD_CONTENT_TYPES,
  MAX_UPLOAD_BYTES,
} from "../files/fileSchemas";
import { getFileStorage } from "../files/storage";
import { createPerson } from "../people/peopleService";
import {
  personCreateSchema,
  type PersonCreateInput,
} from "../people/peopleSchemas";
import {
  IMPORT_ACTIONS,
  type CommitImportParams,
  type ImportAction,
  type ImportPreview,
  type ImportRowResult,
  type ImportServiceContext,
  type PreviewImportInput,
} from "./importSchemas";
import {
  IMPORT_FIELDS,
  parseSpreadsheet,
  type ImportField,
  type ParsedImportRow,
} from "./spreadsheet";

type AnyDb = DbClient | TargetPrismaClient;

type StoredImportPayload = {
  action: ImportAction;
  input?: PersonCreateInput;
  targetId?: string;
  targetVersion?: number;
};

type ImportRowRecord = {
  row_no: number;
  data_enc: Uint8Array;
  errors: unknown;
  outcome: string | null;
};

type PlannedRow = {
  rowNo: number;
  action: ImportAction;
  input?: PersonCreateInput;
  errors?: FieldError[];
  targetId?: string;
  targetVersion?: number;
};

type ExistingPerson = {
  id: string;
  full_name: string;
  role: string;
  email: string | null;
  mobile: string | null;
  joined_on: Date | null;
  address: string | null;
  version: number;
  bank_account_name_enc: Uint8Array | null;
  bank_account_no_enc: Uint8Array | null;
  bank_ifsc_enc: Uint8Array | null;
  id_number_enc: Uint8Array | null;
};

const EXISTING_PERSON_SELECT = {
  id: true,
  full_name: true,
  role: true,
  email: true,
  mobile: true,
  joined_on: true,
  address: true,
  version: true,
  bank_account_name_enc: true,
  bank_account_no_enc: true,
  bank_ifsc_enc: true,
  id_number_enc: true,
} as const;

function validationError(
  path: string,
  code: string,
  message: string,
): DomainError {
  return new DomainError("VALIDATION_FAILED", message, {
    fields: [{ path, code, message }],
  });
}

function forbiddenError(): DomainError {
  return new DomainError(
    "FORBIDDEN",
    "You do not have permission to perform this action.",
  );
}

function audit(
  db: AnyDb,
  input: Parameters<typeof writeAuditLog>[1],
): Promise<unknown> {
  return writeAuditLog(db as DbClient, input);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isImportAction(value: unknown): value is ImportAction {
  return (
    typeof value === "string" &&
    (IMPORT_ACTIONS as readonly string[]).includes(value)
  );
}

function zodErrors(error: z.ZodError): FieldError[] {
  return error.issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.map(String).join(".") : "row",
    code: issue.code.toUpperCase(),
    message: issue.message,
  }));
}

function buildRawInput(
  values: Partial<Record<ImportField, string>>,
): Record<string, string> {
  const input: Record<string, string> = {};
  for (const field of IMPORT_FIELDS) {
    const value = values[field];
    if (value !== undefined) {
      input[field] = value;
    }
  }
  return input;
}

function formatDateOnly(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

function encryptedValue(value: Uint8Array | null): string | null {
  return value ? decryptPii(value) : null;
}

function differsFromExisting(
  existing: ExistingPerson,
  input: PersonCreateInput,
): boolean {
  if (existing.full_name !== input.fullName) {
    return true;
  }
  if (existing.role !== input.role) {
    return true;
  }
  if (
    input.email !== undefined &&
    (existing.email ?? "").toLowerCase() !== input.email.toLowerCase()
  ) {
    return true;
  }
  if (input.mobile !== undefined && existing.mobile !== input.mobile) {
    return true;
  }
  if (formatDateOnly(existing.joined_on) !== input.joinedOn) {
    return true;
  }
  if (input.address !== undefined && existing.address !== input.address) {
    return true;
  }
  if (
    input.bankAccountName !== undefined &&
    encryptedValue(existing.bank_account_name_enc) !== input.bankAccountName
  ) {
    return true;
  }
  if (
    input.bankAccountNumber !== undefined &&
    encryptedValue(existing.bank_account_no_enc) !== input.bankAccountNumber
  ) {
    return true;
  }
  if (
    input.bankIfsc !== undefined &&
    encryptedValue(existing.bank_ifsc_enc) !== input.bankIfsc
  ) {
    return true;
  }
  if (
    input.idNumber !== undefined &&
    encryptedValue(existing.id_number_enc) !== input.idNumber
  ) {
    return true;
  }
  return false;
}

function readErrors(value: unknown): FieldError[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const errors: FieldError[] = [];
  for (const item of value) {
    if (!isRecord(item)) {
      continue;
    }
    const path = typeof item.path === "string" ? item.path : "row";
    const code = typeof item.code === "string" ? item.code : "INVALID";
    const message =
      typeof item.message === "string" ? item.message : "Row is invalid.";
    errors.push({ path, code, message });
  }
  return errors;
}

function buildPreview(
  batchId: string,
  rows: readonly ImportRowRecord[],
): ImportPreview {
  const results: ImportRowResult[] = [];
  let createCount = 0;
  let updateCount = 0;
  let skipCount = 0;
  for (const row of rows) {
    const action: ImportAction = isImportAction(row.outcome)
      ? row.outcome
      : "ERROR";
    if (action === "CREATE") {
      createCount += 1;
    } else if (action === "UPDATE") {
      updateCount += 1;
    } else if (action === "SKIP") {
      skipCount += 1;
    }
    if (action === "ERROR") {
      results.push({
        rowNo: row.row_no,
        action,
        errors: readErrors(row.errors),
      });
    } else {
      results.push({ rowNo: row.row_no, action });
    }
  }
  return { batchId, rows: results, createCount, updateCount, skipCount };
}

function parseStoredPayload(value: Uint8Array): StoredImportPayload {
  const parsed: unknown = JSON.parse(decryptPii(value));
  if (!isRecord(parsed) || !isImportAction(parsed.action)) {
    throw new Error("Stored import row payload is invalid.");
  }
  const payload: StoredImportPayload = { action: parsed.action };
  if (parsed.input !== undefined) {
    payload.input = parsed.input as PersonCreateInput;
  }
  if (typeof parsed.targetId === "string") {
    payload.targetId = parsed.targetId;
  }
  if (typeof parsed.targetVersion === "number") {
    payload.targetVersion = parsed.targetVersion;
  }
  return payload;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}

async function classifyRows(
  tx: DbClient,
  orgId: string,
  parsedRows: readonly ParsedImportRow[],
): Promise<PlannedRow[]> {
  const planned: PlannedRow[] = parsedRows.map((row) => {
    const parsed = personCreateSchema.safeParse(buildRawInput(row.values));
    if (!parsed.success) {
      return {
        rowNo: row.rowNo,
        action: "ERROR",
        errors: zodErrors(parsed.error),
      };
    }
    return {
      rowNo: row.rowNo,
      action: "CREATE",
      input: parsed.data,
    };
  });

  const emails = new Set<string>();
  const mobiles = new Set<string>();
  for (const row of planned) {
    if (row.action !== "CREATE" || !row.input) {
      continue;
    }
    if (row.input.email !== undefined) {
      emails.add(row.input.email.toLowerCase());
    }
    if (row.input.mobile !== undefined) {
      mobiles.add(row.input.mobile);
    }
  }

  const orConditions: Prisma.user_accountWhereInput[] = [];
  if (emails.size > 0) {
    orConditions.push({
      email: { in: [...emails], mode: "insensitive" },
    });
  }
  if (mobiles.size > 0) {
    orConditions.push({ mobile: { in: [...mobiles] } });
  }
  const existingRows: ExistingPerson[] =
    orConditions.length === 0
      ? []
      : await tx.user_account.findMany({
          where: {
            org_id: orgId,
            status: { not: "ARCHIVED" },
            OR: orConditions,
          },
          select: EXISTING_PERSON_SELECT,
        });

  const byId = new Map<string, ExistingPerson>();
  const byEmail = new Map<string, Set<string>>();
  const byMobile = new Map<string, Set<string>>();
  for (const existing of existingRows) {
    byId.set(existing.id, existing);
    if (existing.email !== null) {
      const key = existing.email.toLowerCase();
      const ids = byEmail.get(key) ?? new Set<string>();
      ids.add(existing.id);
      byEmail.set(key, ids);
    }
    if (existing.mobile !== null) {
      const ids = byMobile.get(existing.mobile) ?? new Set<string>();
      ids.add(existing.id);
      byMobile.set(existing.mobile, ids);
    }
  }

  const seenEmails = new Set<string>();
  const seenMobiles = new Set<string>();
  for (const row of planned) {
    if (row.action === "ERROR" || !row.input) {
      continue;
    }
    const input = row.input;
    const matchingIds = new Set<string>();
    if (input.email !== undefined) {
      for (const id of byEmail.get(input.email.toLowerCase()) ?? []) {
        matchingIds.add(id);
      }
    }
    if (input.mobile !== undefined) {
      for (const id of byMobile.get(input.mobile) ?? []) {
        matchingIds.add(id);
      }
    }

    if (matchingIds.size > 1) {
      row.action = "ERROR";
      row.errors = [
        {
          path: "email",
          code: "DUPLICATE",
          message: "Email and mobile match different people.",
        },
      ];
      continue;
    }

    if (matchingIds.size === 1) {
      const id = [...matchingIds][0]!;
      const existing = byId.get(id);
      if (!existing) {
        continue;
      }
      if (differsFromExisting(existing, input)) {
        row.action = "UPDATE";
        row.targetId = existing.id;
        row.targetVersion = existing.version;
      } else {
        row.action = "SKIP";
      }
      continue;
    }

    const duplicateErrors: FieldError[] = [];
    if (
      input.email !== undefined &&
      seenEmails.has(input.email.toLowerCase())
    ) {
      duplicateErrors.push({
        path: "email",
        code: "DUPLICATE",
        message: "Duplicate email in import file.",
      });
    }
    if (input.mobile !== undefined && seenMobiles.has(input.mobile)) {
      duplicateErrors.push({
        path: "mobile",
        code: "DUPLICATE",
        message: "Duplicate mobile in import file.",
      });
    }
    if (duplicateErrors.length > 0) {
      row.action = "ERROR";
      row.errors = duplicateErrors;
      continue;
    }
    if (input.email !== undefined) {
      seenEmails.add(input.email.toLowerCase());
    }
    if (input.mobile !== undefined) {
      seenMobiles.add(input.mobile);
    }
  }

  return planned;
}

function resultRows(planned: readonly PlannedRow[]): ImportRowResult[] {
  return planned.map((row) =>
    row.action === "ERROR"
      ? {
          rowNo: row.rowNo,
          action: row.action,
          errors: row.errors ?? [],
        }
      : { rowNo: row.rowNo, action: row.action },
  );
}

async function applyUpdate(
  tx: DbClient,
  actor: Actor,
  payload: StoredImportPayload,
): Promise<void> {
  const input = personCreateSchema.parse(payload.input);
  if (!payload.targetId) {
    throw new DomainError(
      "CONFLICT",
      "Import row is missing its target person.",
    );
  }
  const data: Prisma.user_accountUpdateManyMutationInput = {
    version: { increment: 1 },
  };
  if (input.fullName !== undefined) {
    data.full_name = input.fullName;
  }
  if (input.role !== undefined) {
    data.role = input.role;
  }
  if (input.email !== undefined) {
    data.email = input.email;
  }
  if (input.mobile !== undefined) {
    data.mobile = input.mobile;
  }
  if (input.joinedOn !== undefined) {
    data.joined_on = new Date(`${input.joinedOn}T00:00:00.000Z`);
  }
  if (input.bankAccountName !== undefined) {
    data.bank_account_name_enc = encryptPii(input.bankAccountName);
  }
  if (input.bankAccountNumber !== undefined) {
    data.bank_account_no_enc = encryptPii(input.bankAccountNumber);
    data.bank_last4 = last4(input.bankAccountNumber);
  }
  if (input.bankIfsc !== undefined) {
    data.bank_ifsc_enc = encryptPii(input.bankIfsc);
  }
  if (input.idNumber !== undefined) {
    data.id_number_enc = encryptPii(input.idNumber);
    data.id_last4 = last4(input.idNumber);
  }
  if (input.address !== undefined) {
    data.address = input.address;
  }
  const updated = await tx.user_account.updateMany({
    where: {
      id: payload.targetId,
      org_id: actor.orgId,
      status: { not: "ARCHIVED" },
      ...(payload.targetVersion !== undefined
        ? { version: payload.targetVersion }
        : {}),
    },
    data,
  });
  if (updated.count !== 1) {
    throw new DomainError(
      "CONFLICT",
      "Person was modified before the import could be committed.",
    );
  }
}

export async function previewImport(
  tx: DbClient,
  rootPrisma: TargetPrismaClient,
  actor: Actor,
  input: PreviewImportInput,
  context: ImportServiceContext,
): Promise<ImportPreview> {
  if (!hasCapability(actor.role, "admin.org")) {
    await audit(rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "import.previewImport",
      entityType: "file_object",
      entityId: input.fileId,
      result: "DENY",
      metadata: { reason: "forbidden_role" },
      requestId: context.requestId,
    });
    throw forbiddenError();
  }

  const file = await tx.file_object.findFirst({
    where: { id: input.fileId, org_id: actor.orgId },
  });
  const denyPreview = async (reason: string, entityType: string) => {
    await audit(rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "import.previewImport",
      entityType,
      entityId: input.fileId,
      result: "DENY",
      metadata: { reason },
      requestId: context.requestId,
    });
  };

  if (!file || file.status === "DELETED") {
    await denyPreview("not_found", "file_object");
    throw new DomainError("NOT_FOUND", "File was not found.");
  }
  if (file.kind !== "IMPORT") {
    await denyPreview("wrong_kind", "file_object");
    throw validationError(
      "fileId",
      "WRONG_KIND",
      "File must be an uploaded import file.",
    );
  }
  if (file.status !== "READY") {
    await denyPreview("not_ready", "file_object");
    throw new DomainError("CONFLICT", "File is not ready for import.");
  }
  if (!ALLOWED_UPLOAD_CONTENT_TYPES.IMPORT.includes(file.content_type)) {
    await denyPreview("unsupported_type", "file_object");
    throw validationError(
      "fileId",
      "UNSUPPORTED_TYPE",
      "File type is not supported for import.",
    );
  }
  if (file.size_bytes > BigInt(MAX_UPLOAD_BYTES.IMPORT)) {
    await denyPreview("size_limit", "file_object");
    throw validationError(
      "fileId",
      "SIZE_LIMIT",
      "Import file exceeds the size limit.",
    );
  }

  const stored = await getFileStorage().getObject(file.storage_key);
  if (!stored) {
    await denyPreview("object_missing", "file_object");
    throw validationError(
      "fileId",
      "NOT_UPLOADED",
      "Uploaded file was not found in private storage.",
    );
  }
  if (stored.body.length > MAX_UPLOAD_BYTES.IMPORT) {
    await denyPreview("size_limit", "file_object");
    throw validationError(
      "fileId",
      "SIZE_LIMIT",
      "Import file exceeds the size limit.",
    );
  }

  const parsedRows = await parseSpreadsheet(
    file.content_type,
    stored.body,
  );
  const planned = await classifyRows(tx, actor.orgId, parsedRows);
  const rows = resultRows(planned);
  const createCount = planned.filter((row) => row.action === "CREATE").length;
  const updateCount = planned.filter((row) => row.action === "UPDATE").length;
  const skipCount = planned.filter((row) => row.action === "SKIP").length;
  const errorCount = planned.filter((row) => row.action === "ERROR").length;

  const batch = await tx.import_batch.create({
    data: {
      org_id: actor.orgId,
      file_id: file.id,
      status: "PREVIEWED",
      created_by: actor.id,
    },
    select: { id: true },
  });

  await tx.import_row.createMany({
    data: planned.map((row) => {
      const payload: StoredImportPayload = { action: row.action };
      if (row.action !== "ERROR" && row.input !== undefined) {
        payload.input = row.input;
      }
      if (row.targetId !== undefined) {
        payload.targetId = row.targetId;
      }
      if (row.targetVersion !== undefined) {
        payload.targetVersion = row.targetVersion;
      }
      return {
        batch_id: batch.id,
        row_no: row.rowNo,
        data_enc: encryptPii(JSON.stringify(payload)),
        errors:
          row.action === "ERROR"
            ? ((row.errors ?? []) as Prisma.InputJsonValue)
            : undefined,
        outcome: row.action,
      };
    }),
  });

  await audit(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "import.previewImport",
    entityType: "import_batch",
    entityId: batch.id,
    result: "ALLOW",
    metadata: {
      fileId: file.id,
      rowCount: rows.length,
      createCount,
      updateCount,
      skipCount,
      errorCount,
    },
    requestId: context.requestId,
  });

  return {
    batchId: batch.id,
    rows,
    createCount,
    updateCount,
    skipCount,
  };
}

export async function commitImport(
  tx: DbClient,
  rootPrisma: TargetPrismaClient,
  actor: Actor,
  params: CommitImportParams,
  context: ImportServiceContext,
): Promise<ImportPreview> {
  if (!hasCapability(actor.role, "admin.org")) {
    await audit(rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "import.commitImport",
      entityType: "import_batch",
      entityId: params.batchId,
      result: "DENY",
      metadata: { reason: "forbidden_role" },
      requestId: context.requestId,
    });
    throw forbiddenError();
  }

  const locked = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id
    FROM import_batch
    WHERE id = ${params.batchId}::uuid
      AND org_id = ${actor.orgId}::uuid
    FOR UPDATE
  `;
  if (locked.length === 0) {
    await audit(rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "import.commitImport",
      entityType: "import_batch",
      entityId: params.batchId,
      result: "DENY",
      metadata: { reason: "not_found" },
      requestId: context.requestId,
    });
    throw new DomainError("NOT_FOUND", "Import batch was not found.");
  }

  const batch = await tx.import_batch.findUnique({
    where: { id: params.batchId },
    include: { import_row: { orderBy: { row_no: "asc" } } },
  });
  if (!batch) {
    throw new DomainError("NOT_FOUND", "Import batch was not found.");
  }

  if (batch.status === "COMMITTED") {
    const preview = buildPreview(batch.id, batch.import_row);
    await audit(tx, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "import.commitImport",
      entityType: "import_batch",
      entityId: batch.id,
      result: "ALLOW",
      metadata: {
        status: "COMMITTED",
        alreadyCommitted: true,
        rowCount: preview.rows.length,
        createCount: preview.createCount,
        updateCount: preview.updateCount,
        skipCount: preview.skipCount,
        errorCount: preview.rows.filter((row) => row.action === "ERROR").length,
      },
      requestId: context.requestId,
    });
    return preview;
  }

  if (batch.status !== "PREVIEWED") {
    await audit(rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "import.commitImport",
      entityType: "import_batch",
      entityId: batch.id,
      result: "DENY",
      metadata: { reason: "not_previewed", status: batch.status },
      requestId: context.requestId,
    });
    throw new DomainError("CONFLICT", "Import batch is not ready to commit.");
  }

  try {
    for (const row of batch.import_row) {
      if (row.outcome === "CREATE") {
        const payload = parseStoredPayload(row.data_enc);
        const input = personCreateSchema.parse(payload.input);
        await createPerson(tx, actor, input, {
          requestId: context.requestId,
          now: context.now,
        });
      } else if (row.outcome === "UPDATE") {
        const payload = parseStoredPayload(row.data_enc);
        await applyUpdate(tx, actor, payload);
      }
    }
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new DomainError(
        "DUPLICATE",
        "An active person with this email or mobile already exists.",
      );
    }
    throw error;
  }

  const committed = await tx.import_batch.updateMany({
    where: {
      id: batch.id,
      org_id: actor.orgId,
      status: "PREVIEWED",
    },
    data: { status: "COMMITTED" },
  });
  if (committed.count !== 1) {
    throw new DomainError(
      "CONFLICT",
      "Import batch was modified before it could be committed.",
    );
  }

  const preview = buildPreview(batch.id, batch.import_row);
  await audit(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "import.commitImport",
    entityType: "import_batch",
    entityId: batch.id,
    result: "ALLOW",
    metadata: {
      status: "COMMITTED",
      rowCount: preview.rows.length,
      createCount: preview.createCount,
      updateCount: preview.updateCount,
      skipCount: preview.skipCount,
      errorCount: preview.rows.filter((row) => row.action === "ERROR").length,
    },
    requestId: context.requestId,
  });
  return preview;
}
