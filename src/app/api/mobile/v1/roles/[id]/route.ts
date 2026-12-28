import {
  jobRoleUpdateSchema,
  setupIdParamsSchema,
} from "../../../../../../server/domain/setup/setupSchemas";
import { updateJobRole } from "../../../../../../server/domain/setup/setupService";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const PATCH = createMobileRoute({
  action: "setup.updateJobRole",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  params: setupIdParamsSchema,
  body: jobRoleUpdateSchema,
  handler: async ({ prisma, actor, params, body, requestId }) => {
    const result = await updateJobRole(
      prisma,
      requireActor(actor),
      params.id,
      body,
      { requestId },
    );
    return { data: result };
  },
});
