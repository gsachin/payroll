import { getMe } from "../../../../../server/domain/identity/service";
import { requireActor } from "../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "auth.getMe",
  auth: "required",
  handler: async ({ prisma, actor }) => {
    const result = await getMe(prisma, requireActor(actor));
    return { data: result };
  },
});
