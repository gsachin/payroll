import { z } from "zod";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PageCursor = {
  readonly c: string;
  readonly i: string;
};

export function encodePageCursor(cursor: PageCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function decodePageCursor(cursor: string): PageCursor | null {
  try {
    const decoded = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    ) as { c?: unknown; i?: unknown };
    if (
      typeof decoded.c !== "string" ||
      Number.isNaN(Date.parse(decoded.c)) ||
      typeof decoded.i !== "string" ||
      !UUID_PATTERN.test(decoded.i)
    ) {
      return null;
    }
    return { c: decoded.c, i: decoded.i };
  } catch {
    return null;
  }
}

export const overviewQuerySchema = z.object({}).strict();

export const activityListQuerySchema = z
  .object({
    cursor: z
      .string()
      .min(1, "cursor must not be empty.")
      .refine((value) => decodePageCursor(value) !== null, {
        message: "cursor is invalid.",
      })
      .optional(),
    limit: z.coerce.number().int().min(1).max(200).optional(),
  })
  .strict();

export const activityIdParamsSchema = z.object({
  id: z.string().uuid("id must be a UUID."),
});

export const commentBodySchema = z.object({
  body: z
    .string()
    .min(1, "body must not be empty.")
    .max(4000, "body must be at most 4000 characters.")
    .refine((value) => value.trim().length > 0, {
      message: "body must not be blank.",
    }),
});

export const notificationListQuerySchema = activityListQuerySchema;

export const notificationIdParamsSchema = z.object({
  id: z.string().uuid("id must be a UUID."),
});

export const pushTokenBodySchema = z.object({
  token: z
    .string()
    .min(1, "token must not be empty.")
    .max(4096, "token must be at most 4096 characters.")
    .refine((value) => value.trim().length > 0, {
      message: "token must not be blank.",
    }),
});

export type ActivityListQuery = z.infer<typeof activityListQuerySchema>;
export type CommentBodyInput = z.infer<typeof commentBodySchema>;
export type NotificationListQuery = z.infer<
  typeof notificationListQuerySchema
>;
export type PushTokenBodyInput = z.infer<typeof pushTokenBodySchema>;
