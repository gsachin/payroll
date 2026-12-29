import { reversePayment } from "../../../../../../../../../server/domain/billing/billingService";
import {
  invoicePaymentParamsSchema,
  reversalReqSchema,
} from "../../../../../../../../../server/domain/billing/billingSchemas";
import { requireActor } from "../../../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "payment.reverse",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  params: invoicePaymentParamsSchema,
  body: reversalReqSchema,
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
    const result = await reversePayment(
      prisma,
      requireActor(actor),
      params.id,
      params.paymentId,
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
