import {
  clientUpdateSchema,
  setupIdParamsSchema,
} from "../../../../../../server/domain/setup/setupSchemas";
import { updateClient } from "../../../../../../server/domain/setup/setupService";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const PATCH = createMobileRoute({
  action: "setup.updateClient",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  params: setupIdParamsSchema,
  body: clientUpdateSchema,
  handler: async ({ prisma, actor, params, body, requestId }) => {
    const result = await updateClient(
      prisma,
      requireActor(actor),
      params.id,
      body,
      { requestId },
    );
    return { data: result };
  },
});
