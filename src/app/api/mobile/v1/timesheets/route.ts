import { timesheetSaveSchema } from "../../../../../server/domain/requests/requestSchemas";
import { saveTimesheet } from "../../../../../server/domain/timesheets/timesheetService";
import { requireActor } from "../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "timesheets.saveTimesheet",
  auth: "required",
  roles: ["EMPLOYEE"],
  idempotent: true,
  body: timesheetSaveSchema,
  handler: async ({ prisma, actor, body, requestId }) => {
    const result = await saveTimesheet(
      prisma,
      requireActor(actor),
      body,
      { requestId },
    );
    return { data: result };
  },
});
