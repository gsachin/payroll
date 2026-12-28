import { forgotPasswordSchema } from "../../../../../../../server/domain/identity/schemas";
import { forgotPassword } from "../../../../../../../server/domain/identity/service";
import {
  clientIp,
  createMobileRoute,
} from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "auth.password.forgot",
  auth: "public",
  body: forgotPasswordSchema,
  handler: async ({ rootPrisma, body, request, requestId }) => {
    const result = await forgotPassword(rootPrisma, body, {
      requestId,
      ip: clientIp(request),
    });
    return { data: result };
  },
});
