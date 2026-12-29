import { listMyPayslips } from "../../../../../../server/domain/payroll/payrollService";
import { myPayslipsQuerySchema } from "../../../../../../server/domain/payroll/payrollSchemas";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "payroll.listMyPayslips",
  auth: "required",
  roles: ["EMPLOYEE"],
  query: myPayslipsQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const result = await listMyPayslips(
      rootPrisma,
      requireActor(actor),
      query,
    );
    return { data: result.data, meta: result.meta };
  },
});
