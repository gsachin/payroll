import { verifySchema } from "../../../../../../../server/domain/identity/schemas";
import { stepUpVerify } from "../../../../../../../server/domain/identity/stepUpService";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "stepUp.verify",
  auth: "required",
  body: verifySchema,
  handler: async ({ rootPrisma, actor, sessionId, body, requestId }) => {
    const result = await stepUpVerify(
      rootPrisma,
      requireActor(actor),
      sessionId,
      body,
      { requestId },
    );
    return { data: result };
  },
});
