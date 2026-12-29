import { requestIdParamsSchema } from "../../../../../../server/domain/requests/requestSchemas";
import { getRequest } from "../../../../../../server/domain/requests/requestService";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "requests.getRequest",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE"],
  params: requestIdParamsSchema,
  handler: async ({ rootPrisma, actor, params, requestId }) => {
    const result = await getRequest(
      rootPrisma,
      rootPrisma,
      requireActor(actor),
      params.id,
      { requestId },
    );
    return { data: result };
  },
});
