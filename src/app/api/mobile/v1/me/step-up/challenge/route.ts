import { challengeSchema } from "../../../../../../../server/domain/identity/schemas";
import { stepUpChallenge } from "../../../../../../../server/domain/identity/stepUpService";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "stepUp.challenge",
  auth: "required",
  body: challengeSchema,
  handler: async ({ rootPrisma, actor, sessionId, body, requestId }) => {
    const result = await stepUpChallenge(
      rootPrisma,
      requireActor(actor),
      sessionId,
      body,
      { requestId },
    );
    return { data: result };
  },
});
