import { readAllNotifications } from "../../../../../../server/domain/activity/notificationService";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "notification.readAll",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE", "VIEWER"],
  handler: async ({ rootPrisma, actor }) => {
    const result = await readAllNotifications(
      rootPrisma,
      requireActor(actor),
    );
    return { data: result };
  },
});
