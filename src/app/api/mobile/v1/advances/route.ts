import {
  giveAdvance,
  listAdvances,
} from "../../../../../server/domain/payroll/advanceService";
import {
  advanceListQuerySchema,
  advanceReqSchema,
} from "../../../../../server/domain/payroll/advanceSchemas";
import { requireActor } from "../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "advance.list",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  query: advanceListQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const result = await listAdvances(rootPrisma, requireActor(actor), query);
    return { data: result.data, meta: result.meta };
  },
});

export const POST = createMobileRoute({
  action: "advance.give",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  body: advanceReqSchema,
  handler: async ({ prisma, actor, body, requestId, sessionId, request, rootPrisma }) => {
    const result = await giveAdvance(prisma, requireActor(actor), body, {
      requestId,
      sessionId,
      stepUpGrant: request.headers.get("x-step-up-grant"),
      rootPrisma,
    });
    return { data: result };
  },
});
