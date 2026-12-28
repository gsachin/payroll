import { createHash } from "node:crypto";

import type { Prisma } from "../../generated/prisma-target/client";
import type { DbClient, TargetPrismaClient } from "./db";
import { DomainError } from "./errors";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value !== null && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      const item = source[key];
      if (item === undefined) continue;
      sorted[key] = canonicalize(item);
    }
    return sorted;
  }
  return value;
}

export function idempotencyRequestHash(body: unknown): string {
  const canonical = canonicalize(body);
  const serialized = JSON.stringify(canonical === undefined ? null : canonical);
  return createHash("sha256").update(serialized).digest("hex");
}

export function requireIdempotencyKey(request: Request): string {
  const key = request.headers.get("idempotency-key")?.trim();
  if (!key) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "Idempotency-Key header is required.",
      {
        fields: [
          {
            path: "Idempotency-Key",
            code: "REQUIRED",
            message: "Idempotency-Key header is required.",
          },
        ],
      },
    );
  }
  if (!UUID_PATTERN.test(key)) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "Idempotency-Key header must be a UUID.",
      {
        fields: [
          {
            path: "Idempotency-Key",
            code: "INVALID",
            message: "Idempotency-Key header must be a UUID.",
          },
        ],
      },
    );
  }
  return key;
}

export type IdempotentRequestInput = {
  readonly orgId: string;
  readonly actorId: string;
  readonly key: string;
  readonly action: string;
  readonly requestHash: string;
  readonly now?: Date;
  readonly ttlMs?: number;
};

export type IdempotentResult<T> = {
  readonly status: number;
  readonly body: T;
  readonly replayed: boolean;
};

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}

export async function executeIdempotent<T>(
  prisma: TargetPrismaClient,
  input: IdempotentRequestInput,
  run: (tx: DbClient) => Promise<{ status: number; body: T }>,
): Promise<IdempotentResult<T>> {
  const now = input.now ?? new Date();
  const expiresAt = new Date(
    now.getTime() + (input.ttlMs ?? DEFAULT_TTL_MS),
  );

  try {
    return await prisma.$transaction(async (tx) => {
      await tx.idempotency_key.create({
        data: {
          org_id: input.orgId,
          actor_id: input.actorId,
          key: input.key,
          action: input.action,
          request_hash: input.requestHash,
          expires_at: expiresAt,
        },
      });
      const result = await run(tx);
      await tx.idempotency_key.update({
        where: {
          org_id_actor_id_key: {
            org_id: input.orgId,
            actor_id: input.actorId,
            key: input.key,
          },
        },
        data: {
          response_status: result.status,
          response_body: result.body as Prisma.InputJsonValue,
        },
      });
      return {
        status: result.status,
        body: result.body,
        replayed: false,
      };
    });
  } catch (error) {
    if (!isUniqueConstraintError(error)) {
      throw error;
    }
    const existing = await prisma.idempotency_key.findUnique({
      where: {
        org_id_actor_id_key: {
          org_id: input.orgId,
          actor_id: input.actorId,
          key: input.key,
        },
      },
    });
    if (!existing) {
      throw error;
    }
    if (
      existing.action !== input.action ||
      existing.request_hash !== input.requestHash
    ) {
      throw new DomainError(
        "IDEMPOTENCY_CONFLICT",
        "Idempotency-Key was already used with a different request.",
      );
    }
    if (
      existing.response_status === null ||
      existing.response_body === null
    ) {
      throw new DomainError(
        "CONFLICT",
        "The original request has not finished yet.",
      );
    }
    return {
      status: existing.response_status,
      body: existing.response_body as T,
      replayed: true,
    };
  }
}
