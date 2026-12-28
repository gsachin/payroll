import { createHash, randomUUID } from "node:crypto";

import { CAPABILITY_MATRIX, requireCapability } from "../identity/capabilities";
import type { Actor } from "../../platform/auth";
import { writeAuditLog } from "../../platform/audit";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError } from "../../platform/errors";
import type {
  FinalizeUploadInput,
  UploadRequestInput,
} from "./fileSchemas";
import { getFileStorage, type FileStorage } from "./storage";

export const UPLOAD_URL_TTL_SECONDS = 15 * 60;
export const DOWNLOAD_URL_TTL_SECONDS = 5 * 60;

export type UploadDto = {
  readonly fileId: string;
  readonly uploadUrl: string;
  readonly expiresAt: string;
};

export type FileRefDto = {
  readonly fileId: string;
  readonly status: "PENDING" | "READY";
};

export type DownloadDto = {
  readonly url: string;
  readonly expiresAt: string;
};

function validationError(path: string, code: string, message: string) {
  return new DomainError("VALIDATION_FAILED", message, {
    fields: [{ path, code, message }],
  });
}

function sha256Hex(body: Buffer): string {
  return createHash("sha256").update(body).digest("hex");
}

export async function createUpload(
  tx: DbClient,
  actor: Actor,
  input: UploadRequestInput,
  context: { requestId: string; now?: Date; storage?: FileStorage },
): Promise<UploadDto> {
  const storage = context.storage ?? getFileStorage();
  const fileId = randomUUID();
  const storageKey = `${actor.orgId}/${fileId}`;
  await tx.file_object.create({
    data: {
      id: fileId,
      org_id: actor.orgId,
      kind: input.kind,
      storage_key: storageKey,
      file_name: input.fileName,
      content_type: input.contentType,
      size_bytes: BigInt(input.sizeBytes),
      status: "PENDING",
      uploaded_by: actor.id,
    },
  });
  const signed = storage.createUploadUrl(
    storageKey,
    input.contentType,
    UPLOAD_URL_TTL_SECONDS,
    context.now ?? new Date(),
  );
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "file.createUpload",
    entityType: "file_object",
    entityId: fileId,
    result: "ALLOW",
    metadata: {
      kind: input.kind,
      fileName: input.fileName,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
    },
    requestId: context.requestId,
  });
  return {
    fileId,
    uploadUrl: signed.url,
    expiresAt: signed.expiresAt.toISOString(),
  };
}

export async function finalizeUpload(
  tx: DbClient,
  rootPrisma: TargetPrismaClient | DbClient,
  actor: Actor,
  fileId: string,
  input: FinalizeUploadInput,
  context: { requestId: string; now?: Date; storage?: FileStorage },
): Promise<FileRefDto> {
  const storage = context.storage ?? getFileStorage();
  const row = await tx.file_object.findFirst({
    where: { id: fileId, org_id: actor.orgId },
  });
  if (!row || row.status === "DELETED") {
    await writeAuditLog(rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "file.finalizeUpload",
      entityType: "file_object",
      entityId: fileId,
      result: "DENY",
      metadata: { reason: "not_found" },
      requestId: context.requestId,
    });
    throw new DomainError("NOT_FOUND", "File was not found.");
  }
  if (row.uploaded_by !== actor.id) {
    await writeAuditLog(rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "file.finalizeUpload",
      entityType: "file_object",
      entityId: fileId,
      result: "DENY",
      metadata: { reason: "not_uploader" },
      requestId: context.requestId,
    });
    throw new DomainError(
      "FORBIDDEN",
      "Only the uploader can finalize this file.",
    );
  }
  if (row.status === "READY") {
    if (row.sha256 === input.sha256) {
      return { fileId: row.id, status: "READY" };
    }
    throw new DomainError("CONFLICT", "File is already finalized.");
  }

  const stored = await storage.getObject(row.storage_key);
  if (!stored) {
    await writeAuditLog(rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "file.finalizeUpload",
      entityType: "file_object",
      entityId: fileId,
      result: "DENY",
      metadata: { reason: "object_missing" },
      requestId: context.requestId,
    });
    throw validationError(
      "file",
      "NOT_UPLOADED",
      "Uploaded file was not found in private storage.",
    );
  }
  if (BigInt(stored.body.length) !== row.size_bytes) {
    await writeAuditLog(rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "file.finalizeUpload",
      entityType: "file_object",
      entityId: fileId,
      result: "DENY",
      metadata: { reason: "size_mismatch" },
      requestId: context.requestId,
    });
    throw validationError(
      "sizeBytes",
      "MISMATCH",
      "Uploaded file size does not match the upload request.",
    );
  }
  const actualSha256 = sha256Hex(stored.body);
  if (actualSha256 !== input.sha256) {
    await writeAuditLog(rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "file.finalizeUpload",
      entityType: "file_object",
      entityId: fileId,
      result: "DENY",
      metadata: { reason: "checksum_mismatch" },
      requestId: context.requestId,
    });
    throw validationError(
      "sha256",
      "MISMATCH",
      "Uploaded file checksum does not match.",
    );
  }

  const updated = await tx.file_object.updateMany({
    where: { id: fileId, org_id: actor.orgId, status: "PENDING" },
    data: { status: "READY", sha256: actualSha256 },
  });
  if (updated.count !== 1) {
    throw new DomainError("CONFLICT", "File was already finalized.");
  }
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "file.finalizeUpload",
    entityType: "file_object",
    entityId: fileId,
    result: "ALLOW",
    metadata: { kind: row.kind, sizeBytes: Number(row.size_bytes) },
    requestId: context.requestId,
  });
  return { fileId, status: "READY" };
}

export async function createDownload(
  db: TargetPrismaClient | DbClient,
  actor: Actor,
  fileId: string,
  context: { requestId: string; now?: Date; storage?: FileStorage },
): Promise<DownloadDto> {
  const storage = context.storage ?? getFileStorage();
  const now = context.now ?? new Date();
  requireCapability(actor, "files.view_download");
  const row = await db.file_object.findFirst({
    where: { id: fileId, org_id: actor.orgId },
  });
  if (!row || row.status === "DELETED") {
    await writeAuditLog(db, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "file.createDownload",
      entityType: "file_object",
      entityId: fileId,
      result: "DENY",
      metadata: { reason: "not_found" },
      requestId: context.requestId,
    });
    throw new DomainError("NOT_FOUND", "File was not found.");
  }
  const effect = CAPABILITY_MATRIX["files.view_download"][actor.role];
  if (effect === "own" && row.uploaded_by !== actor.id) {
    await writeAuditLog(db, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "file.createDownload",
      entityType: "file_object",
      entityId: fileId,
      result: "DENY",
      metadata: { reason: "not_owner" },
      requestId: context.requestId,
    });
    throw new DomainError(
      "FORBIDDEN",
      "You do not have permission to download this file.",
    );
  }
  if (row.status !== "READY") {
    await writeAuditLog(db, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "file.createDownload",
      entityType: "file_object",
      entityId: fileId,
      result: "DENY",
      metadata: { reason: "not_ready" },
      requestId: context.requestId,
    });
    throw new DomainError("CONFLICT", "File is not ready for download.");
  }
  const signed = storage.createDownloadUrl(
    row.storage_key,
    DOWNLOAD_URL_TTL_SECONDS,
    now,
  );
  await writeAuditLog(db, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "file.createDownload",
    entityType: "file_object",
    entityId: fileId,
    result: "ALLOW",
    metadata: { kind: row.kind },
    requestId: context.requestId,
  });
  return { url: signed.url, expiresAt: signed.expiresAt.toISOString() };
}
