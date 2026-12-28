import { loginSchema } from "../../../../../../server/domain/identity/schemas";
import { login } from "../../../../../../server/domain/identity/service";
import {
  clientIp,
  createMobileRoute,
} from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "auth.login",
  auth: "public",
  body: loginSchema,
  handler: async ({ rootPrisma, body, request, requestId }) => {
    const tokens = await login(rootPrisma, body, {
      requestId,
      ip: clientIp(request),
    });
    return { data: tokens };
  },
});
