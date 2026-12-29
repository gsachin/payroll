import { exitPerson } from "../../../../../../../server/domain/people/peopleService";
import { personIdParamsSchema } from "../../../../../../../server/domain/people/peopleSchemas";
import {
  exitReqSchema,
} from "../../../../../../../server/domain/people/settlementSchemas";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "people.exit",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  params: personIdParamsSchema,
  body: exitReqSchema,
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
    const result = await exitPerson(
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
