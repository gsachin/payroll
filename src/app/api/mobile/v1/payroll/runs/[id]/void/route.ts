import { voidPayRun } from "../../../../../../../../server/domain/payroll/payrollService";
import {
  payRunParamsSchema,
  voidPayRunReqSchema,
} from "../../../../../../../../server/domain/payroll/payrollSchemas";
import { requireActor } from "../../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "payroll.void",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  params: payRunParamsSchema,
  body: voidPayRunReqSchema,
  handler: async ({ prisma, rootPrisma, actor, params, body, requestId, sessionId, request }) => {
    const result = await voidPayRun(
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
