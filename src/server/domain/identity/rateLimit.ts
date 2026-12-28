import { writeAuditLog } from "../../platform/audit";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError } from "../../platform/errors";

type RateLimitClient = DbClient | TargetPrismaClient;

type CountRow = {
  count: bigint | number | string;
};

export type RateLimitInput = {
  readonly action: string;
  readonly rateKey: string;
  readonly limit: number;
  readonly windowMs: number;
  readonly countAll?: boolean;
  readonly now: Date;
  readonly requestId: string;
  readonly orgId?: string | null;
  readonly actorId?: string | null;
  readonly entityType?: string | null;
  readonly entityId?: string | null;
};

export async function enforceRateLimit(
  db: RateLimitClient,
  input: RateLimitInput,
): Promise<void> {
  const windowStart = new Date(input.now.getTime() - input.windowMs);
  const client = db as TargetPrismaClient;
  const rows = input.countAll
    ? await client.$queryRaw<CountRow[]>`
        SELECT count(*)::bigint AS count
        FROM security_audit_log
        WHERE action = ${input.action}
          AND created_at >= ${windowStart}
          AND metadata->>'rateKey' = ${input.rateKey}
      `
    : await client.$queryRaw<CountRow[]>`
        SELECT count(*)::bigint AS count
        FROM security_audit_log
        WHERE action = ${input.action}
          AND result = 'DENY'
          AND created_at >= ${windowStart}
          AND metadata->>'rateKey' = ${input.rateKey}
      `;
  const count = Number(rows[0]?.count ?? 0);
  if (count < input.limit) {
    return;
  }
  const retryAfterSeconds = Math.ceil(input.windowMs / 1000);
  await writeAuditLog(db as DbClient, {
    orgId: input.orgId ?? null,
    actorId: input.actorId ?? null,
    action: input.action,
    entityType: input.entityType ?? null,
    entityId: input.entityId ?? null,
    result: "DENY",
    metadata: { rateKey: input.rateKey, rateLimited: true },
    requestId: input.requestId,
  });
  throw new DomainError(
    "RATE_LIMITED",
    "Too many requests. Please try again later.",
    { details: { retryAfterSeconds } },
  );
}
