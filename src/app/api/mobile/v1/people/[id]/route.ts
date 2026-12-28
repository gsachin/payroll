import {
  personIdParamsSchema,
  personUpdateSchema,
} from "../../../../../../server/domain/people/peopleSchemas";
import {
  deleteTestPerson,
  getPerson,
  updatePerson,
} from "../../../../../../server/domain/people/peopleService";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "people.getPerson",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"],
  params: personIdParamsSchema,
  handler: async ({ rootPrisma, actor, params, requestId }) => {
    const result = await getPerson(
      rootPrisma,
      requireActor(actor),
      params.id,
      { requestId },
    );
    return { data: result };
  },
});

export const PATCH = createMobileRoute({
  action: "people.updatePerson",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  params: personIdParamsSchema,
  body: personUpdateSchema,
  handler: async ({
    prisma,
    rootPrisma,
    actor,
    sessionId,
    params,
    body,
    request,
    requestId,
  }) => {
    const grant = request.headers.get("x-step-up-grant")?.trim() || null;
    const result = await updatePerson(
      prisma,
      rootPrisma,
      requireActor(actor),
      sessionId,
      params.id,
      grant,
      body,
      { requestId },
    );
    return { data: result };
  },
});

export const DELETE = createMobileRoute({
  action: "people.deleteTestPerson",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  params: personIdParamsSchema,
  handler: async ({
    prisma,
    rootPrisma,
    actor,
    sessionId,
    params,
    request,
    requestId,
  }) => {
    const grant = request.headers.get("x-step-up-grant")?.trim() || null;
    const result = await deleteTestPerson(
      prisma,
      rootPrisma,
      requireActor(actor),
      sessionId,
      params.id,
      grant,
      { requestId },
    );
    return { data: result };
  },
});
