import { createHash } from "node:crypto";
import { z } from "zod";

import type { TargetPrismaClient } from "../platform/db";
import { getFileStorage, type FileStorage } from "../domain/files/storage";

export const DEFAULT_LEASE_MS = 30_000;
export const DEFAULT_MAX_ATTEMPTS = 5;
export const DEFAULT_BACKOFF_MS = 30_000;

export type OutboxJob = {
  readonly id: string;
  readonly orgId: string;
  readonly eventType: string;
  readonly aggregateId: string;
  readonly payload: Record<string, unknown>;
  readonly attempts: number;
  readonly lockedAt: Date | null;
};

export type OutboxHandlerContext = {
  readonly prisma: TargetPrismaClient;
  readonly storage: FileStorage;
  readonly now: Date;
};

export type OutboxHandler = (
  job: OutboxJob,
  context: OutboxHandlerContext,
) => Promise<void>;

export type OutboxHandlers = Readonly<Record<string, OutboxHandler>>;

export type ProcessOutboxResult = {
  readonly processed: boolean;
  readonly eventId?: string;
  readonly outcome?: "DONE" | "RETRY" | "DEAD_LETTER";
  readonly attempts?: number;
};

type OutboxRow = {
  id: string;
  org_id: string;
  event_type: string;
  aggregate_id: string;
  payload: unknown;
  attempts: number;
  locked_at: Date | null;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function mapRow(row: OutboxRow): OutboxJob {
  return {
    id: row.id,
    orgId: row.org_id,
    eventType: row.event_type,
    aggregateId: row.aggregate_id,
    payload: isPlainObject(row.payload) ? row.payload : {},
    attempts: row.attempts,
    lockedAt: row.locked_at,
  };
}

export async function claimNextOutboxEvent(
  prisma: TargetPrismaClient,
  options: { now?: Date; leaseMs?: number } = {},
): Promise<OutboxJob | null> {
  const now = options.now ?? new Date();
  const leaseMs = options.leaseMs ?? DEFAULT_LEASE_MS;
  const staleBefore = new Date(now.getTime() - leaseMs);
  const rows = await prisma.$queryRaw<OutboxRow[]>`
    WITH candidate AS (
      SELECT id
      FROM outbox_event
      WHERE (status = 'PENDING' AND available_at <= ${now})
         OR (
           status = 'PROCESSING'
           AND locked_at IS NOT NULL
           AND locked_at <= ${staleBefore}
         )
      ORDER BY available_at ASC, id ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    UPDATE outbox_event o
    SET status = 'PROCESSING',
        locked_at = ${now},
        attempts = o.attempts + 1
    FROM candidate c
    WHERE o.id = c.id
    RETURNING o.id, o.org_id, o.event_type, o.aggregate_id, o.payload,
              o.attempts, o.locked_at
  `;
  const row = rows[0];
  return row ? mapRow(row) : null;
}

const generatePayloadSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  contentType: z.string().trim().min(1),
  content: z.string(),
});

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}

export const handleFileGenerate: OutboxHandler = async (job, context) => {
  const payload = generatePayloadSchema.parse(job.payload);
  const storageKey = `outbox/${job.id}`;
  const existing = await context.prisma.file_object.findUnique({
    where: { storage_key: storageKey },
    select: { id: true },
  });
  if (existing) {
    return;
  }
  const bytes = Buffer.from(payload.content, "utf8");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  await context.storage.putObject(storageKey, bytes, payload.contentType);
  try {
    await context.prisma.file_object.create({
      data: {
        org_id: job.orgId,
        kind: "DOCUMENT",
        entity_type: "outbox_event",
        entity_id: job.id,
        storage_key: storageKey,
        file_name: payload.fileName,
        content_type: payload.contentType,
        size_bytes: BigInt(bytes.length),
        sha256,
        status: "READY",
      },
    });
  } catch (error) {
    if (!isUniqueConstraintError(error)) {
      throw error;
    }
  }
};

export const DEFAULT_OUTBOX_HANDLERS: OutboxHandlers = {
  "file.generate": handleFileGenerate,
};

export async function executeOutboxJob(
  prisma: TargetPrismaClient,
  job: OutboxJob,
  options: {
    now?: Date;
    handlers?: OutboxHandlers;
    storage?: FileStorage;
  } = {},
): Promise<void> {
  const handlers = { ...DEFAULT_OUTBOX_HANDLERS, ...(options.handlers ?? {}) };
  const handler = handlers[job.eventType];
  if (!handler) {
    throw new Error(`No outbox handler registered for ${job.eventType}.`);
  }
  await handler(job, {
    prisma,
    storage: options.storage ?? getFileStorage(),
    now: options.now ?? new Date(),
  });
}

function errorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.slice(0, 500);
}

export async function processNextOutboxEvent(
  prisma: TargetPrismaClient,
  options: {
    now?: Date;
    leaseMs?: number;
    maxAttempts?: number;
    backoffMs?: number;
    handlers?: OutboxHandlers;
    storage?: FileStorage;
  } = {},
): Promise<ProcessOutboxResult> {
  const now = options.now ?? new Date();
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const backoffMs = options.backoffMs ?? DEFAULT_BACKOFF_MS;
  const job = await claimNextOutboxEvent(prisma, {
    now,
    leaseMs: options.leaseMs,
  });
  if (!job) {
    return { processed: false };
  }

  try {
    await executeOutboxJob(prisma, job, {
      now,
      handlers: options.handlers,
      storage: options.storage,
    });
    await prisma.outbox_event.updateMany({
      where: {
        id: job.id,
        status: "PROCESSING",
        ...(job.lockedAt ? { locked_at: job.lockedAt } : {}),
      },
      data: {
        status: "DONE",
        locked_at: null,
        last_error: null,
      },
    });
    return {
      processed: true,
      eventId: job.id,
      outcome: "DONE",
      attempts: job.attempts,
    };
  } catch (error) {
    const lastError = errorMessage(error);
    const deadLetter = job.attempts >= maxAttempts;
    const nextAvailableAt = new Date(
      now.getTime() + backoffMs * 2 ** Math.max(0, job.attempts - 1),
    );
    await prisma.outbox_event.updateMany({
      where: {
        id: job.id,
        status: "PROCESSING",
        ...(job.lockedAt ? { locked_at: job.lockedAt } : {}),
      },
      data: {
        status: deadLetter ? "FAILED" : "PENDING",
        locked_at: null,
        last_error: lastError,
        ...(deadLetter ? {} : { available_at: nextAvailableAt }),
      },
    });
    return {
      processed: true,
      eventId: job.id,
      outcome: deadLetter ? "DEAD_LETTER" : "RETRY",
      attempts: job.attempts,
    };
  }
}
