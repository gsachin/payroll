import { pinSchema } from "../../../../../../../server/domain/identity/schemas";
import { setPin } from "../../../../../../../server/domain/identity/stepUpService";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "stepUp.setPin",
  auth: "required",
  body: pinSchema,
  handler: async ({ rootPrisma, actor, body, requestId }) => {
    const result = await setPin(rootPrisma, requireActor(actor), body, {
      requestId,
    });
    return { data: result };
  },
});
