import {
  requestDecisionSchema,
  requestIdParamsSchema,
} from "../../../../../../../server/domain/requests/requestSchemas";
import { decideRequest } from "../../../../../../../server/domain/requests/requestService";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "requests.decideRequest",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR"],
  idempotent: true,
  params: requestIdParamsSchema,
  body: requestDecisionSchema,
  handler: async ({
    prisma,
    rootPrisma,
    actor,
    params,
    body,
    requestId,
  }) => {
    const result = await decideRequest(
      prisma,
      rootPrisma,
      requireActor(actor),
      params.id,
      body,
      { requestId },
    );
    return { data: result };
  },
});
