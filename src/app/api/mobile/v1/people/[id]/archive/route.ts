import {
  archivePersonSchema,
  personIdParamsSchema,
} from "../../../../../../../server/domain/people/peopleSchemas";
import { archivePerson } from "../../../../../../../server/domain/people/peopleService";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "people.archivePerson",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  params: personIdParamsSchema,
  body: archivePersonSchema,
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
    const result = await archivePerson(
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
