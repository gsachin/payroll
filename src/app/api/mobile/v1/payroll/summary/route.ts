import { getPayrollSummary } from "../../../../../../server/domain/payroll/payrollService";
import { payrollSummaryQuerySchema } from "../../../../../../server/domain/payroll/payrollSchemas";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "payroll.getSummary",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"],
  query: payrollSummaryQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const result = await getPayrollSummary(
      rootPrisma,
      requireActor(actor),
      query,
    );
    return { data: result.data, meta: result.meta };
  },
});
