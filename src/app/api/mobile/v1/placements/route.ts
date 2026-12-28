import {
  placementCreateSchema,
  placementListQuerySchema,
} from "../../../../../server/domain/setup/setupSchemas";
import {
  createPlacement,
  listPlacements,
} from "../../../../../server/domain/setup/setupService";
import { requireActor } from "../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "setup.listPlacements",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR"],
  query: placementListQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const page = await listPlacements(rootPrisma, requireActor(actor), query);
    return { data: page.data, meta: page.meta };
  },
});

export const POST = createMobileRoute({
  action: "setup.createPlacement",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  body: placementCreateSchema,
  handler: async ({ prisma, actor, body, requestId }) => {
    const result = await createPlacement(prisma, requireActor(actor), body, {
      requestId,
    });
    return { data: result };
  },
});
