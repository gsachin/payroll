import { createHash } from "node:crypto";
import { z } from "zod";

import type { TargetPrismaClient } from "../platform/db";
import { getFileStorage, type FileStorage } from "../domain/files/storage";
import { renderPayslipPdf } from "../domain/payroll/payslipPdf";
import { renderSettlementPdf } from "../domain/people/settlementPdf";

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

const payslipPayloadSchema = z.object({
  lineId: z.string().uuid(),
});

const payslipSnapshotSchema = z.object({
  periodStart: z.string(),
  periodEnd: z.string(),
  policyVersion: z.string(),
  employeeId: z.string(),
  name: z.string(),
  payableDays: z.number(),
  grossPaise: z.number().int(),
  netPaise: z.number().int(),
  items: z.array(
    z.object({
      kind: z.string(),
      description: z.string(),
      workDate: z.string().optional(),
      amountPaise: z.number().int(),
    }),
  ),
});

/**
 * PAY-02 "payslip PDF outbox": renders the payslip strictly from the
 * snapshot frozen when the run was drafted, stores it as a private PAYSLIP
 * file and links it from the pay line. Retry-idempotent through the unique
 * storage key.
 */
export const handlePayslipGenerate: OutboxHandler = async (job, context) => {
  const payload = payslipPayloadSchema.parse(job.payload);
  const line = await context.prisma.pay_line.findUnique({
    where: { id: payload.lineId },
    include: { pay_run: true },
  });
  if (!line || line.pay_run.org_id !== job.orgId) {
    throw new Error(`Pay line ${payload.lineId} was not found.`);
  }
  if (!line.payslip_snapshot) {
    throw new Error(`Pay line ${payload.lineId} has no payslip snapshot.`);
  }
  const snapshot = payslipSnapshotSchema.parse(line.payslip_snapshot);
  const employee = await context.prisma.user_account.findUnique({
    where: { id: line.employee_id },
    select: { full_name: true },
  });
  if (!employee) {
    throw new Error(`Employee ${line.employee_id} was not found.`);
  }
  const bytes = renderPayslipPdf({
    name: employee.full_name,
    employeeId: snapshot.employeeId,
    periodStart: snapshot.periodStart,
    periodEnd: snapshot.periodEnd,
    payableDays: snapshot.payableDays,
    status: line.status,
    ...(line.paid_at ? { paidAt: line.paid_at.toISOString() } : {}),
    ...(line.payment_reference
      ? { paymentReference: line.payment_reference }
      : {}),
    ...(line.bank_last4 ? { bankLast4: line.bank_last4 } : {}),
    grossPaise: snapshot.grossPaise,
    netPaise: snapshot.netPaise,
    items: snapshot.items,
  });
  const storageKey = `payslip/${line.id}/${job.id}`;
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  let file = await context.prisma.file_object.findUnique({
    where: { storage_key: storageKey },
    select: { id: true },
  });
  if (!file) {
    await context.storage.putObject(storageKey, bytes, "application/pdf");
    try {
      const created = await context.prisma.file_object.create({
        data: {
          org_id: job.orgId,
          kind: "PAYSLIP",
          entity_type: "pay_line",
          entity_id: line.id,
          storage_key: storageKey,
          file_name: `payslip-${line.id}.pdf`,
          content_type: "application/pdf",
          size_bytes: BigInt(bytes.length),
          sha256,
          status: "READY",
          uploaded_by: line.paid_by,
        },
      });
      file = { id: created.id };
    } catch (error) {
      if (!isUniqueConstraintError(error)) {
        throw error;
      }
      file = await context.prisma.file_object.findUniqueOrThrow({
        where: { storage_key: storageKey },
        select: { id: true },
      });
    }
  }
  if (line.payslip_file_id !== file.id) {
    await context.prisma.pay_line.update({
      where: { id: line.id },
      data: { payslip_file_id: file.id },
    });
  }
};

const settlementPayloadSchema = z.object({
  settlementId: z.string().uuid(),
});

const settlementSnapshotSchema = z.object({
  employeeId: z.string().uuid(),
  lastWorkingDate: z.string(),
  reason: z.string(),
  netPaise: z.number().int(),
  items: z.array(
    z.object({
      kind: z.string(),
      description: z.string(),
      workDate: z.string().optional(),
      amountPaise: z.number().int(),
    }),
  ),
});

/**
 * PPL-04 "settlement PDF outbox": renders the settlement statement strictly
 * from the snapshot frozen when the person exited, stores it as a private
 * SETTLEMENT file and links it to the settlement.
 */
export const handleSettlementPdf: OutboxHandler = async (job, context) => {
  const payload = settlementPayloadSchema.parse(job.payload);
  const settlement = await context.prisma.settlement.findUnique({
    where: { id: payload.settlementId },
  });
  if (!settlement) {
    throw new Error(`Settlement ${payload.settlementId} was not found.`);
  }
  if (!settlement.snapshot) {
    throw new Error(`Settlement ${payload.settlementId} has no snapshot.`);
  }
  const employee = await context.prisma.user_account.findUnique({
    where: { id: settlement.employee_id },
    select: { org_id: true, full_name: true },
  });
  if (!employee || employee.org_id !== job.orgId) {
    throw new Error(`Settlement ${payload.settlementId} was not found.`);
  }
  const snapshot = settlementSnapshotSchema.parse(settlement.snapshot);
  const bytes = renderSettlementPdf({
    name: employee.full_name,
    employeeId: snapshot.employeeId,
    lastWorkingDate: snapshot.lastWorkingDate,
    status: settlement.status,
    reason: snapshot.reason,
    netPaise: snapshot.netPaise,
    items: snapshot.items,
  });
  const storageKey = `settlement/${settlement.id}/${job.id}`;
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  let file = await context.prisma.file_object.findUnique({
    where: { storage_key: storageKey },
    select: { id: true },
  });
  if (!file) {
    await context.storage.putObject(storageKey, bytes, "application/pdf");
    try {
      const created = await context.prisma.file_object.create({
        data: {
          org_id: job.orgId,
          kind: "SETTLEMENT",
          entity_type: "settlement",
          entity_id: settlement.id,
          storage_key: storageKey,
          file_name: `settlement-${settlement.id}.pdf`,
          content_type: "application/pdf",
          size_bytes: BigInt(bytes.length),
          sha256,
          status: "READY",
          uploaded_by: null,
        },
      });
      file = { id: created.id };
    } catch (error) {
      if (!isUniqueConstraintError(error)) {
        throw error;
      }
      file = await context.prisma.file_object.findUniqueOrThrow({
        where: { storage_key: storageKey },
        select: { id: true },
      });
    }
  }
  if (settlement.file_id !== file.id) {
    await context.prisma.settlement.update({
      where: { id: settlement.id },
      data: { file_id: file.id },
    });
  }
};

export const DEFAULT_OUTBOX_HANDLERS: OutboxHandlers = {
  "file.generate": handleFileGenerate,
  "payroll.payslip": handlePayslipGenerate,
  "settlement.pdf": handleSettlementPdf,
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
