import { changePasswordSchema } from "../../../../../../server/domain/identity/schemas";
import { changePassword } from "../../../../../../server/domain/identity/service";
import { requireActor } from "../../../../../../server/platform/auth";
import {
  clientIp,
  createMobileRoute,
} from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "auth.password.change",
  auth: "required",
  body: changePasswordSchema,
  handler: async ({
    rootPrisma,
    actor,
    sessionId,
    body,
    request,
    requestId,
  }) => {
    const result = await changePassword(
      rootPrisma,
      requireActor(actor),
      sessionId,
      body,
      { requestId, ip: clientIp(request) },
    );
    return { data: result };
  },
});
