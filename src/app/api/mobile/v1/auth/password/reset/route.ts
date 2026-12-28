import { resetPasswordSchema } from "../../../../../../../server/domain/identity/schemas";
import { resetPassword } from "../../../../../../../server/domain/identity/service";
import {
  clientIp,
  createMobileRoute,
} from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "auth.password.reset",
  auth: "public",
  body: resetPasswordSchema,
  handler: async ({ rootPrisma, body, request, requestId }) => {
    const result = await resetPassword(rootPrisma, body, {
      requestId,
      ip: clientIp(request),
    });
    return { data: result };
  },
});
