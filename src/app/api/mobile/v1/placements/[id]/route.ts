import {
  placementUpdateSchema,
  setupIdParamsSchema,
} from "../../../../../../server/domain/setup/setupSchemas";
import { updatePlacement } from "../../../../../../server/domain/setup/setupService";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const PATCH = createMobileRoute({
  action: "setup.updatePlacement",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  params: setupIdParamsSchema,
  body: placementUpdateSchema,
  handler: async ({ prisma, actor, params, body, requestId }) => {
    const result = await updatePlacement(
      prisma,
      requireActor(actor),
      params.id,
      body,
      { requestId },
    );
    return { data: result };
  },
});
