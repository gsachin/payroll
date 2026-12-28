import { getAppConfig } from "../../../../../../server/domain/identity/service";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "platform.getAppConfig",
  auth: "public",
  handler: () => ({ data: getAppConfig() }),
});
