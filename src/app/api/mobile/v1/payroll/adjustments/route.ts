import {
  createAdjustment,
  listAdjustments,
} from "../../../../../../server/domain/payroll/payrollService";
import {
  adjustmentReqSchema,
  adjustmentsQuerySchema,
} from "../../../../../../server/domain/payroll/payrollSchemas";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "payroll.listAdjustments",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  query: adjustmentsQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const result = await listAdjustments(
      rootPrisma,
      requireActor(actor),
      query,
    );
    return { data: result.data, meta: result.meta };
  },
});

export const POST = createMobileRoute({
  action: "payroll.createAdjustment",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  body: adjustmentReqSchema,
  handler: async ({ prisma, rootPrisma, actor, body, requestId, sessionId, request }) => {
    const result = await createAdjustment(
      prisma,
      requireActor(actor),
      body,
      {
        requestId,
        sessionId,
        stepUpGrant: request.headers.get("x-step-up-grant"),
        rootPrisma,
      },
    );
    return { data: result };
  },
});
