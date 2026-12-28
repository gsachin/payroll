import type { Prisma } from "../../generated/prisma-target/client";
import type { DbClient } from "./db";

const SENSITIVE_KEY =
  /(password|passwd|pin|token|secret|bank|account|idnumber|id_number)/i;

function redact(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(redact);
  }
  if (value !== null && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const output: Record<string, unknown> = {};
    for (const key of Object.keys(source)) {
      output[key] = SENSITIVE_KEY.test(key) ? "[REDACTED]" : redact(source[key]);
    }
    return output;
  }
  return value;
}

export type WriteAuditLogInput = {
  readonly orgId: string | null;
  readonly actorId: string | null;
  readonly action: string;
  readonly entityType?: string | null;
  readonly entityId?: string | null;
  readonly result: "ALLOW" | "DENY";
  readonly metadata?: Record<string, unknown> | null;
  readonly requestId: string;
};

export async function writeAuditLog(
  db: DbClient,
  input: WriteAuditLogInput,
) {
  const metadata =
    input.metadata === undefined || input.metadata === null
      ? undefined
      : (redact(input.metadata) as Prisma.InputJsonValue);
  return db.security_audit_log.create({
    data: {
      org_id: input.orgId,
      actor_id: input.actorId,
      action: input.action,
      entity_type: input.entityType ?? null,
      entity_id: input.entityId ?? null,
      result: input.result,
      metadata,
      request_id: input.requestId,
    },
  });
}
