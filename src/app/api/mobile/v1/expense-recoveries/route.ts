import {
  createRecovery,
  listRecoveries,
} from "../../../../../server/domain/payroll/advanceService";
import {
  advanceListQuerySchema,
  recoveryReqSchema,
} from "../../../../../server/domain/payroll/advanceSchemas";
import { requireActor } from "../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "recovery.list",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  query: advanceListQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const result = await listRecoveries(rootPrisma, requireActor(actor), query);
    return { data: result.data, meta: result.meta };
  },
});

export const POST = createMobileRoute({
  action: "recovery.create",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  body: recoveryReqSchema,
  handler: async ({ prisma, actor, body, requestId, sessionId, request, rootPrisma }) => {
    const result = await createRecovery(prisma, requireActor(actor), body, {
      requestId,
      sessionId,
      stepUpGrant: request.headers.get("x-step-up-grant"),
      rootPrisma,
    });
    return { data: result };
  },
});
