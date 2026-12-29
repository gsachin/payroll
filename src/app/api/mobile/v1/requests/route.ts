import {
  requestCreateSchema,
  requestListQuerySchema,
} from "../../../../../server/domain/requests/requestSchemas";
import {
  createRequest,
  listRequests,
} from "../../../../../server/domain/requests/requestService";
import { requireActor } from "../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "requests.listRequests",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE"],
  query: requestListQuerySchema,
  handler: async ({ rootPrisma, actor, query, requestId }) => {
    const page = await listRequests(
      rootPrisma,
      requireActor(actor),
      query,
      { requestId },
    );
    return { data: page.data, meta: page.meta };
  },
});

export const POST = createMobileRoute({
  action: "requests.createRequest",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE"],
  idempotent: true,
  body: requestCreateSchema,
  handler: async ({
    prisma,
    rootPrisma,
    actor,
    sessionId,
    request,
    body,
    requestId,
  }) => {
    const grantToken =
      request.headers.get("x-step-up-grant")?.trim() || null;
    const result = await createRequest(
      prisma,
      rootPrisma,
      requireActor(actor),
      sessionId,
      grantToken,
      body,
      { requestId },
    );
    return { data: result };
  },
});
