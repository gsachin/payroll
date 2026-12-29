import {
  listInvoices,
  createInvoice,
} from "../../../../../server/domain/billing/billingService";
import {
  invoicesQuerySchema,
  invoiceReqSchema,
} from "../../../../../server/domain/billing/billingSchemas";
import { requireActor } from "../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "invoice.list",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"],
  query: invoicesQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const result = await listInvoices(rootPrisma, requireActor(actor), query);
    return { data: result.data, meta: result.meta };
  },
});

export const POST = createMobileRoute({
  action: "invoice.create",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  body: invoiceReqSchema,
  handler: async ({ prisma, rootPrisma, actor, body, requestId, sessionId, request }) => {
    const result = await createInvoice(prisma, requireActor(actor), body, {
      requestId,
      sessionId,
      stepUpGrant: request.headers.get("x-step-up-grant"),
      rootPrisma,
    });
    return { data: result };
  },
});
