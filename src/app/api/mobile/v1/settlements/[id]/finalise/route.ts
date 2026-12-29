import {
  reasonReqSchema,
  settlementIdParamsSchema,
} from "../../../../../../../server/domain/people/settlementSchemas";
import { finaliseSettlement } from "../../../../../../../server/domain/people/settlementService";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "settlement.finalise",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  params: settlementIdParamsSchema,
  body: reasonReqSchema,
  handler: async ({
    prisma,
    rootPrisma,
    actor,
    sessionId,
    params,
    body,
    request,
    requestId,
  }) => {
    const grant = request.headers.get("x-step-up-grant")?.trim() || null;
    const result = await finaliseSettlement(
      prisma,
      requireActor(actor),
      params.id,
      body,
      {
        requestId,
        sessionId,
        stepUpGrant: grant,
        rootPrisma,
      },
    );
    return { data: result };
  },
});
