import {
  clientCreateSchema,
  listSetupQuerySchema,
} from "../../../../../server/domain/setup/setupSchemas";
import {
  createClient,
  listClients,
} from "../../../../../server/domain/setup/setupService";
import { requireActor } from "../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "setup.listClients",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "VIEWER"],
  query: listSetupQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const page = await listClients(rootPrisma, requireActor(actor), query);
    return { data: page.data, meta: page.meta };
  },
});

export const POST = createMobileRoute({
  action: "setup.createClient",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  body: clientCreateSchema,
  handler: async ({ prisma, actor, body, requestId }) => {
    const result = await createClient(prisma, requireActor(actor), body, {
      requestId,
    });
    return { data: result };
  },
});
