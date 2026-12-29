import { payLine } from "../../../../../../../../server/domain/payroll/payrollService";
import {
  payLineParamsSchema,
  payLineReqSchema,
} from "../../../../../../../../server/domain/payroll/payrollSchemas";
import { requireActor } from "../../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "payroll.payLine",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  params: payLineParamsSchema,
  body: payLineReqSchema,
  handler: async ({ prisma, rootPrisma, actor, params, body, requestId, sessionId, request }) => {
    const result = await payLine(
      prisma,
      requireActor(actor),
      params.id,
      body,
      {
        requestId,
        sessionId,
        stepUpGrant: request.headers.get("x-step-up-grant"),
        rootPrisma,
      },
    );
    return { data: result };
  },
});
