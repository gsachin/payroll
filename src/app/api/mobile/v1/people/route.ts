import {
  listPeopleQuerySchema,
  personCreateSchema,
} from "../../../../../server/domain/people/peopleSchemas";
import {
  createPerson,
  listPeople,
} from "../../../../../server/domain/people/peopleService";
import { requireActor } from "../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "people.listPeople",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"],
  query: listPeopleQuerySchema,
  handler: async ({ rootPrisma, actor, query, requestId }) => {
    const page = await listPeople(
      rootPrisma,
      requireActor(actor),
      query,
      { requestId },
    );
    return { data: page.data, meta: page.meta };
  },
});

export const POST = createMobileRoute({
  action: "people.createPerson",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  body: personCreateSchema,
  handler: async ({ prisma, actor, body, requestId }) => {
    const result = await createPerson(
      prisma,
      requireActor(actor),
      body,
      { requestId },
    );
    return { data: result };
  },
});
