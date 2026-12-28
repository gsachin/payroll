import type { Prisma } from "../../generated/prisma-target/client";
import type { DbClient } from "./db";

export type EnqueueOutboxInput = {
  readonly orgId: string;
  readonly eventType: string;
  readonly aggregateId: string;
  readonly payload: Record<string, unknown>;
  readonly availableAt?: Date;
};

export async function enqueueOutboxEvent(
  db: DbClient,
  input: EnqueueOutboxInput,
) {
  return db.outbox_event.create({
    data: {
      org_id: input.orgId,
      event_type: input.eventType,
      aggregate_id: input.aggregateId,
      payload: input.payload as Prisma.InputJsonValue,
      available_at: input.availableAt ?? new Date(),
    },
  });
}
