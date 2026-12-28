import { refreshSchema } from "../../../../../../server/domain/identity/schemas";
import { refresh } from "../../../../../../server/domain/identity/service";
import {
  clientIp,
  createMobileRoute,
} from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "auth.refresh",
  auth: "public",
  body: refreshSchema,
  handler: async ({ rootPrisma, body, request, requestId }) => {
    const tokens = await refresh(rootPrisma, body, {
      requestId,
      ip: clientIp(request),
    });
    return { data: tokens };
  },
});
