import { preferencesSchema } from "../../../../../../server/domain/identity/schemas";
import { updatePreferences } from "../../../../../../server/domain/identity/service";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const PATCH = createMobileRoute({
  action: "auth.updatePreferences",
  auth: "required",
  idempotent: true,
  body: preferencesSchema,
  handler: async ({ prisma, actor, body, requestId }) => {
    const result = await updatePreferences(prisma, requireActor(actor), body, {
      requestId,
    });
    return { data: result };
  },
});
