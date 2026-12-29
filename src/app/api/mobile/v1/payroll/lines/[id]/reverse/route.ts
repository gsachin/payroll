import { reversePayLine } from "../../../../../../../../server/domain/payroll/payrollService";
import {
  payLineParamsSchema,
  reversePayLineReqSchema,
} from "../../../../../../../../server/domain/payroll/payrollSchemas";
import { requireActor } from "../../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "payroll.reversePayLine",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  params: payLineParamsSchema,
  body: reversePayLineReqSchema,
  handler: async ({ prisma, rootPrisma, actor, params, body, requestId, sessionId, request }) => {
    const result = await reversePayLine(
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
