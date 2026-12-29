import { rosterQuerySchema } from "../../../../../../server/domain/attendance/attendanceSchemas";
import { getRoster } from "../../../../../../server/domain/attendance/attendanceService";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "attendance.getRoster",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR"],
  query: rosterQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const roster = await getRoster(rootPrisma, requireActor(actor), query);
    return { data: roster };
  },
});
