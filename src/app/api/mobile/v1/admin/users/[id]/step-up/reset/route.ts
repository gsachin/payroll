import { resetPinParamsSchema } from "../../../../../../../../../server/domain/identity/schemas";
import { resetPin } from "../../../../../../../../../server/domain/identity/stepUpService";
import { requireActor } from "../../../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "stepUp.resetPin",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  params: resetPinParamsSchema,
  handler: async ({
    prisma,
    rootPrisma,
    actor,
    sessionId,
    params,
    request,
    requestId,
  }) => {
    const grant = request.headers.get("x-step-up-grant")?.trim() || null;
    const result = await resetPin(
      prisma,
      rootPrisma,
      requireActor(actor),
      sessionId,
      params.id,
      grant,
      { requestId },
    );
    return { data: result };
  },
});
