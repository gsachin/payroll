import { notificationIdParamsSchema } from "../../../../../../../server/domain/activity/activitySchemas";
import { readNotification } from "../../../../../../../server/domain/activity/notificationService";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "notification.read",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE", "VIEWER"],
  params: notificationIdParamsSchema,
  handler: async ({ rootPrisma, actor, params }) => {
    const result = await readNotification(
      rootPrisma,
      requireActor(actor),
      params.id,
    );
    return { data: result };
  },
});
