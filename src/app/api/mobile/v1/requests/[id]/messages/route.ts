import {
  requestIdParamsSchema,
  requestMessageBodySchema,
} from "../../../../../../../server/domain/requests/requestSchemas";
import { addMessage } from "../../../../../../../server/domain/requests/requestService";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "requests.addMessage",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE"],
  idempotent: true,
  params: requestIdParamsSchema,
  body: requestMessageBodySchema,
  handler: async ({
    prisma,
    rootPrisma,
    actor,
    params,
    body,
    requestId,
  }) => {
    const result = await addMessage(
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
