import { getPayRun } from "../../../../../../../server/domain/payroll/payrollService";
import { payRunParamsSchema } from "../../../../../../../server/domain/payroll/payrollSchemas";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "payroll.getRun",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  params: payRunParamsSchema,
  handler: async ({ rootPrisma, actor, params }) => {
    const result = await getPayRun(rootPrisma, requireActor(actor), params.id);
    return { data: result };
  },
});
