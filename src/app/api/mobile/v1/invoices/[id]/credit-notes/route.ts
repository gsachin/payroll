import { createCreditNote } from "../../../../../../../server/domain/billing/billingService";
import {
  creditNoteReqSchema,
  invoiceIdParamsSchema,
} from "../../../../../../../server/domain/billing/billingSchemas";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "credit_note.create",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  params: invoiceIdParamsSchema,
  body: creditNoteReqSchema,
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
    const result = await createCreditNote(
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
