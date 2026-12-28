import { deviceKeySchema } from "../../../../../../server/domain/identity/schemas";
import { registerDeviceKey } from "../../../../../../server/domain/identity/stepUpService";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "stepUp.registerDeviceKey",
  auth: "required",
  body: deviceKeySchema,
  handler: async ({ rootPrisma, actor, sessionId, body, requestId }) => {
    const result = await registerDeviceKey(
      rootPrisma,
      requireActor(actor),
      sessionId,
      body,
      { requestId },
    );
    return { data: result };
  },
});
