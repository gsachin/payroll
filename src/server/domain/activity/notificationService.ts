import type { Prisma } from "../../../generated/prisma-target/client";
import type { Actor } from "../../platform/auth";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError } from "../../platform/errors";
import {
  decodePageCursor,
  encodePageCursor,
  type NotificationListQuery,
  type PushTokenBodyInput,
} from "./activitySchemas";

type AnyDb = DbClient | TargetPrismaClient;

const DEFAULT_LIMIT = 50;

export type NotificationDto = {
  readonly id: string;
  readonly type: string;
  readonly deepLink: string;
  readonly readAt?: string;
};

export type NotificationPage = {
  readonly data: NotificationDto[];
  readonly meta: {
    readonly hasMore: boolean;
    readonly nextCursor?: string;
  };
};

export type NotifyUserInput = {
  readonly orgId: string;
  readonly userId: string;
  readonly type: string;
  readonly deepLink: string;
};

/**
 * T52 step 1: push payloads carry only the notification type and the deep
 * link. Amounts, bank/ID data and other personal data must never be included.
 */
export function buildPushPayload(
  type: string,
  deepLink: string,
): { readonly type: string; readonly deepLink: string } {
  return { type, deepLink };
}

export async function notifyUser(
  db: AnyDb,
  input: NotifyUserInput,
): Promise<{
  readonly id: string;
  readonly user_id: string;
  readonly type: string;
  readonly deep_link: string;
  readonly read_at: Date | null;
  readonly created_at: Date;
}> {
  const notification = await db.notification.create({
    data: {
      user_id: input.userId,
      type: input.type,
      deep_link: input.deepLink,
    },
  });
  const payload = buildPushPayload(input.type, input.deepLink);
  await db.outbox_event.create({
    data: {
      org_id: input.orgId,
      event_type: "notification.push",
      aggregate_id: notification.id,
      payload: payload as Prisma.InputJsonValue,
    },
  });
  return notification;
}

function toNotificationDto(row: {
  id: string;
  type: string;
  deep_link: string;
  read_at: Date | null;
}): NotificationDto {
  return {
    id: row.id,
    type: row.type,
    deepLink: row.deep_link,
    ...(row.read_at ? { readAt: row.read_at.toISOString() } : {}),
  };
}

export async function listNotifications(
  db: AnyDb,
  actor: Actor,
  query: NotificationListQuery,
): Promise<NotificationPage> {
  const limit = query.limit ?? DEFAULT_LIMIT;
  const cursor = query.cursor ? decodePageCursor(query.cursor) : null;
  const cursorTime = cursor ? new Date(cursor.c) : null;

  const rows = await db.notification.findMany({
    where: {
      user_id: actor.id,
      ...(cursor && cursorTime
        ? {
            OR: [
              { created_at: { lt: cursorTime } },
              { created_at: cursorTime, id: { lt: cursor.i } },
            ],
          }
        : {}),
    },
    orderBy: [{ created_at: "desc" }, { id: "desc" }],
    take: limit + 1,
  });

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];
  return {
    data: page.map(toNotificationDto),
    meta: {
      hasMore,
      ...(hasMore && last
        ? {
            nextCursor: encodePageCursor({
              c: last.created_at.toISOString(),
              i: last.id,
            }),
          }
        : {}),
    },
  };
}

export async function readNotification(
  db: AnyDb,
  actor: Actor,
  notificationId: string,
  now: Date = new Date(),
): Promise<{ readonly ok: true }> {
  const row = await db.notification.findFirst({
    where: { id: notificationId, user_id: actor.id },
    select: { id: true, read_at: true },
  });
  if (!row) {
    throw new DomainError("NOT_FOUND", "Notification was not found.");
  }
  if (row.read_at === null) {
    await db.notification.updateMany({
      where: { id: row.id, user_id: actor.id, read_at: null },
      data: { read_at: now },
    });
  }
  return { ok: true };
}

export async function readAllNotifications(
  db: AnyDb,
  actor: Actor,
  now: Date = new Date(),
): Promise<{ readonly ok: true }> {
  await db.notification.updateMany({
    where: { user_id: actor.id, read_at: null },
    data: { read_at: now },
  });
  return { ok: true };
}

async function requireCurrentSession(
  db: AnyDb,
  actor: Actor,
  sessionId: string | null,
): Promise<string> {
  if (!sessionId) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  const session = await db.device_session.findFirst({
    where: { id: sessionId, user_id: actor.id },
    select: { id: true },
  });
  if (!session) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  return session.id;
}

export async function putPushToken(
  db: AnyDb,
  actor: Actor,
  sessionId: string | null,
  input: PushTokenBodyInput,
): Promise<{ readonly ok: true }> {
  const activeSessionId = await requireCurrentSession(db, actor, sessionId);
  await db.push_token.upsert({
    where: { token: input.token },
    create: {
      token: input.token,
      session_id: activeSessionId,
      invalid_at: null,
    },
    update: {
      session_id: activeSessionId,
      invalid_at: null,
    },
  });
  return { ok: true };
}

export async function deletePushToken(
  db: AnyDb,
  actor: Actor,
  sessionId: string | null,
): Promise<{ readonly ok: true }> {
  const activeSessionId = await requireCurrentSession(db, actor, sessionId);
  await db.push_token.deleteMany({
    where: { session_id: activeSessionId },
  });
  return { ok: true };
}
