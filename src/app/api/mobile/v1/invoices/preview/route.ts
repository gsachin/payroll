import { previewInvoice } from "../../../../../../server/domain/billing/billingService";
import { invoicePreviewQuerySchema } from "../../../../../../server/domain/billing/billingSchemas";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "invoice.preview",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  query: invoicePreviewQuerySchema,
  handler: async ({ prisma, actor, query }) => {
    const result = await previewInvoice(prisma, requireActor(actor), query);
    return { data: result };
  },
});
