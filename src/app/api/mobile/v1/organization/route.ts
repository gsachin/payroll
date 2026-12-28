import { organizationUpdateSchema } from "../../../../../server/domain/policy/policySchemas";
import {
  getOrganization,
  updateOrganization,
} from "../../../../../server/domain/setup/organizationService";
import { requireActor } from "../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "setup.getOrganization",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE", "VIEWER"],
  handler: async ({ rootPrisma, actor }) => {
    const result = await getOrganization(rootPrisma, requireActor(actor));
    return { data: result };
  },
});

export const PATCH = createMobileRoute({
  action: "setup.updateOrganization",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  body: organizationUpdateSchema,
  handler: async ({ prisma, actor, body, requestId }) => {
    const result = await updateOrganization(
      prisma,
      requireActor(actor),
      body,
      { requestId },
    );
    return { data: result };
  },
});
