import {
  listPayments,
  recordPayment,
} from "../../../../../../../server/domain/billing/billingService";
import {
  invoiceIdParamsSchema,
  paymentReqSchema,
  paymentsQuerySchema,
} from "../../../../../../../server/domain/billing/billingSchemas";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "payment.list",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"],
  params: invoiceIdParamsSchema,
  query: paymentsQuerySchema,
  handler: async ({ prisma, actor, params, query }) => {
    const result = await listPayments(
      prisma,
      requireActor(actor),
      params.id,
      query,
    );
    return { data: result.data, meta: result.meta };
  },
});

export const POST = createMobileRoute({
  action: "payment.record",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR"],
  idempotent: true,
  params: invoiceIdParamsSchema,
  body: paymentReqSchema,
  handler: async ({
    prisma,
    rootPrisma,
    actor,
    params,
    body,
    requestId,
    sessionId,
    request,
  }) => {
    const result = await recordPayment(
      prisma,
      requireActor(actor),
      params.id,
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
