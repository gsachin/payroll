import { leaveBalancesQuerySchema } from "../../../../../../../server/domain/leave/leaveSchemas";
import { getLeaveBalances } from "../../../../../../../server/domain/leave/leaveService";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "leave.getLeaveBalances",
  auth: "required",
  roles: ["EMPLOYEE"],
  query: leaveBalancesQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const page = await getLeaveBalances(
      rootPrisma,
      requireActor(actor),
      query,
    );
    return { data: page.data, meta: page.meta };
  },
});
