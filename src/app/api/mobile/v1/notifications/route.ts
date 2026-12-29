import { notificationListQuerySchema } from "../../../../../server/domain/activity/activitySchemas";
import { listNotifications } from "../../../../../server/domain/activity/notificationService";
import { requireActor } from "../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "notification.list",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE", "VIEWER"],
  query: notificationListQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const result = await listNotifications(
      rootPrisma,
      requireActor(actor),
      query,
    );
    return { data: result.data, meta: result.meta };
  },
});
