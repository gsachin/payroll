import { overviewQuerySchema } from "../../../../../server/domain/activity/activitySchemas";
import { getOverview } from "../../../../../server/domain/activity/overviewService";
import { requireActor } from "../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "overview.get",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "VIEWER"],
  query: overviewQuerySchema,
  handler: async ({ rootPrisma, actor }) => {
    const result = await getOverview(rootPrisma, requireActor(actor));
    return { data: result.data, meta: result.meta };
  },
});
