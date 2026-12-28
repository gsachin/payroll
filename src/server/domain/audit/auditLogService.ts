import type { Actor } from "../../platform/auth";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError } from "../../platform/errors";
import type { AuditLogQuery } from "../policy/policySchemas";

export type AuditEntryDto = {
  readonly action: string;
  readonly actorId?: string;
  readonly result: "ALLOW" | "DENY";
  readonly createdAt: string;
};

export type AuditLogPage = {
  readonly data: AuditEntryDto[];
  readonly meta: {
    readonly hasMore: boolean;
    readonly nextCursor?: string;
  };
};

type AnyDb = DbClient | TargetPrismaClient;

type CursorPayload = {
  readonly createdAt: string;
  readonly id: string;
};

const DEFAULT_LIMIT = 50;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function encodeCursor(payload: CursorPayload): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function decodeCursor(cursor: string): CursorPayload {
  try {
    const decoded = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    ) as Partial<CursorPayload>;
    if (
      typeof decoded.createdAt !== "string" ||
      Number.isNaN(Date.parse(decoded.createdAt)) ||
      typeof decoded.id !== "string" ||
      !UUID_PATTERN.test(decoded.id)
    ) {
      throw new Error("invalid cursor");
    }
    return { createdAt: decoded.createdAt, id: decoded.id };
  } catch {
    throw new DomainError("VALIDATION_FAILED", "Cursor is invalid.", {
      fields: [
        {
          path: "cursor",
          code: "INVALID",
          message: "Cursor is invalid.",
        },
      ],
    });
  }
}

export async function listAuditLog(
  db: AnyDb,
  actor: Actor,
  query: AuditLogQuery,
): Promise<AuditLogPage> {
  const limit = query.limit ?? DEFAULT_LIMIT;
  const cursor = query.cursor ? decodeCursor(query.cursor) : null;
  const cursorDate = cursor ? new Date(cursor.createdAt) : null;

  const rows = await db.security_audit_log.findMany({
    where: {
      org_id: actor.orgId,
      ...(cursor && cursorDate
        ? {
            OR: [
              { created_at: { lt: cursorDate } },
              { created_at: cursorDate, id: { lt: cursor.id } },
            ],
          }
        : {}),
    },
    orderBy: [{ created_at: "desc" }, { id: "desc" }],
    take: limit + 1,
  });

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const last = pageRows[pageRows.length - 1];
  const data: AuditEntryDto[] = pageRows.map((row) => ({
    action: row.action,
    ...(row.actor_id ? { actorId: row.actor_id } : {}),
    result: row.result === "DENY" ? "DENY" : "ALLOW",
    createdAt: row.created_at.toISOString(),
  }));

  return {
    data,
    meta: {
      hasMore,
      ...(hasMore && last
        ? {
            nextCursor: encodeCursor({
              createdAt: last.created_at.toISOString(),
              id: last.id,
            }),
          }
        : {}),
    },
  };
}
