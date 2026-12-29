import { getMyPayslip } from "../../../../../../../server/domain/payroll/payrollService";
import { payLineParamsSchema } from "../../../../../../../server/domain/payroll/payrollSchemas";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "payroll.getMyPayslip",
  auth: "required",
  roles: ["EMPLOYEE"],
  params: payLineParamsSchema,
  handler: async ({ rootPrisma, actor, params }) => {
    const result = await getMyPayslip(
      rootPrisma,
      requireActor(actor),
      params.id,
    );
    return { data: result };
  },
});
