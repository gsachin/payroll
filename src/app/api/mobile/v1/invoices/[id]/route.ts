import { getInvoice } from "../../../../../../server/domain/billing/billingService";
import { invoiceIdParamsSchema } from "../../../../../../server/domain/billing/billingSchemas";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "invoice.get",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"],
  params: invoiceIdParamsSchema,
  handler: async ({ rootPrisma, actor, params }) => {
    const result = await getInvoice(
      rootPrisma,
      requireActor(actor),
      params.id,
    );
    return { data: result };
  },
});
