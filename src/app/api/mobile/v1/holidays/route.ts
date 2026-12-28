import {
  holidayCreateSchema,
  listSetupQuerySchema,
} from "../../../../../server/domain/setup/setupSchemas";
import {
  createHoliday,
  listHolidays,
} from "../../../../../server/domain/setup/setupService";
import { requireActor } from "../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "setup.listHolidays",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE", "VIEWER"],
  query: listSetupQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const page = await listHolidays(rootPrisma, requireActor(actor), query);
    return { data: page.data, meta: page.meta };
  },
});

export const POST = createMobileRoute({
  action: "setup.createHoliday",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  body: holidayCreateSchema,
  handler: async ({ prisma, actor, body, requestId }) => {
    const result = await createHoliday(prisma, requireActor(actor), body, {
      requestId,
    });
    return { data: result };
  },
});
