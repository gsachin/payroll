import { logout } from "../../../../../../server/domain/identity/service";
import { requireActor } from "../../../../../../server/platform/auth";
import {
  clientIp,
  createMobileRoute,
} from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "auth.logout",
  auth: "required",
  handler: async ({ rootPrisma, actor, sessionId, request, requestId }) => {
    const result = await logout(rootPrisma, requireActor(actor), sessionId, {
      requestId,
      ip: clientIp(request),
    });
    return { data: result };
  },
});
