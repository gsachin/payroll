import { timesheetIdParamsSchema } from "../../../../../../server/domain/requests/requestSchemas";
import { getTimesheet } from "../../../../../../server/domain/timesheets/timesheetService";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "timesheets.getTimesheet",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE"],
  params: timesheetIdParamsSchema,
  handler: async ({ rootPrisma, actor, params, requestId }) => {
    const result = await getTimesheet(
      rootPrisma,
      requireActor(actor),
      params.id,
      { requestId },
    );
    return { data: result };
  },
});
