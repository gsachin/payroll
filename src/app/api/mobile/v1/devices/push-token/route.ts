import { pushTokenBodySchema } from "../../../../../../server/domain/activity/activitySchemas";
import {
  deletePushToken,
  putPushToken,
} from "../../../../../../server/domain/activity/notificationService";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "notification.putPushToken",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE", "VIEWER"],
  body: pushTokenBodySchema,
  handler: async ({ rootPrisma, actor, sessionId, body }) => {
    const result = await putPushToken(
      rootPrisma,
      requireActor(actor),
      sessionId,
      body,
    );
    return { data: result };
  },
});

export const DELETE = createMobileRoute({
  action: "notification.deletePushToken",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE", "VIEWER"],
  handler: async ({ rootPrisma, actor, sessionId }) => {
    const result = await deletePushToken(
      rootPrisma,
      requireActor(actor),
      sessionId,
    );
    return { data: result };
  },
});
