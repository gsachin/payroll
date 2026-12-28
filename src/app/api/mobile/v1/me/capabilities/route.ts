import { getCapabilities } from "../../../../../../server/domain/identity/stepUpService";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "accessControl.getCapabilities",
  auth: "required",
  handler: async ({ rootPrisma, actor }) => {
    const result = await getCapabilities(rootPrisma, requireActor(actor));
    return { data: result };
  },
});
