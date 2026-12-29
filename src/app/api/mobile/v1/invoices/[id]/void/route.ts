import { voidInvoice } from "../../../../../../../server/domain/billing/billingService";
import {
  invoiceIdParamsSchema,
  voidInvoiceReqSchema,
} from "../../../../../../../server/domain/billing/billingSchemas";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "invoice.void",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  params: invoiceIdParamsSchema,
  body: voidInvoiceReqSchema,
  handler: async ({ prisma, rootPrisma, actor, params, body, requestId, sessionId, request }) => {
    const result = await voidInvoice(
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
