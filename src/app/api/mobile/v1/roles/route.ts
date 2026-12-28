import {
  jobRoleCreateSchema,
  listSetupQuerySchema,
} from "../../../../../server/domain/setup/setupSchemas";
import {
  createJobRole,
  listJobRoles,
} from "../../../../../server/domain/setup/setupService";
import { requireActor } from "../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "setup.listJobRoles",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  query: listSetupQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const page = await listJobRoles(rootPrisma, requireActor(actor), query);
    return { data: page.data, meta: page.meta };
  },
});

export const POST = createMobileRoute({
  action: "setup.createJobRole",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  body: jobRoleCreateSchema,
  handler: async ({ prisma, actor, body, requestId }) => {
    const result = await createJobRole(prisma, requireActor(actor), body, {
      requestId,
    });
    return { data: result };
  },
});
