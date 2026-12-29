import { listMyAdvances } from "../../../../../../server/domain/payroll/advanceService";
import { advanceListQuerySchema } from "../../../../../../server/domain/payroll/advanceSchemas";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "advance.listMine",
  auth: "required",
  roles: ["EMPLOYEE"],
  query: advanceListQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const result = await listMyAdvances(
      rootPrisma,
      requireActor(actor),
      query,
    );
    return { data: result.data, meta: result.meta };
  },
});
