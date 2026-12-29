import { adjustAdvance } from "../../../../../../../server/domain/payroll/advanceService";
import {
  advanceAdjustReqSchema,
  advanceParamsSchema,
} from "../../../../../../../server/domain/payroll/advanceSchemas";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "advance.adjust",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  params: advanceParamsSchema,
  body: advanceAdjustReqSchema,
  handler: async ({
    prisma,
    actor,
    params,
    body,
    requestId,
    sessionId,
    request,
    rootPrisma,
  }) => {
    const result = await adjustAdvance(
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
