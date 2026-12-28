import {
  projectUpdateSchema,
  setupIdParamsSchema,
} from "../../../../../../server/domain/setup/setupSchemas";
import { updateProject } from "../../../../../../server/domain/setup/setupService";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const PATCH = createMobileRoute({
  action: "setup.updateProject",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  params: setupIdParamsSchema,
  body: projectUpdateSchema,
  handler: async ({ prisma, actor, params, body, requestId }) => {
    const result = await updateProject(
      prisma,
      requireActor(actor),
      params.id,
      body,
      { requestId },
    );
    return { data: result };
  },
});
