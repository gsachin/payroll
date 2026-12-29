import { exportPayroll } from "../../../../../../server/domain/payroll/payrollService";
import { payrollExportReqSchema } from "../../../../../../server/domain/payroll/payrollSchemas";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "payroll.export",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"],
  idempotent: true,
  body: payrollExportReqSchema,
  handler: async ({ prisma, actor, body, requestId }) => {
    const result = await exportPayroll(prisma, requireActor(actor), body, {
      requestId,
    });
    return { data: result };
  },
});
