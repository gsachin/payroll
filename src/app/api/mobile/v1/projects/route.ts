import {
  listSetupQuerySchema,
  projectCreateSchema,
} from "../../../../../server/domain/setup/setupSchemas";
import {
  createProject,
  listProjects,
} from "../../../../../server/domain/setup/setupService";
import { requireActor } from "../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "setup.listProjects",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"],
  query: listSetupQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const page = await listProjects(rootPrisma, requireActor(actor), query);
    return { data: page.data, meta: page.meta };
  },
});

export const POST = createMobileRoute({
  action: "setup.createProject",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  body: projectCreateSchema,
  handler: async ({ prisma, actor, body, requestId }) => {
    const result = await createProject(prisma, requireActor(actor), body, {
      requestId,
    });
    return { data: result };
  },
});
