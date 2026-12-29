import { activityListQuerySchema } from "../../../../../server/domain/activity/activitySchemas";
import { listActivity } from "../../../../../server/domain/activity/activityService";
import { requireActor } from "../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "activity.list",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE", "VIEWER"],
  query: activityListQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const result = await listActivity(rootPrisma, requireActor(actor), query);
    return { data: result.data, meta: result.meta };
  },
});
