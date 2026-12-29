import { myAttendanceQuerySchema } from "../../../../../../server/domain/attendance/attendanceSchemas";
import { getMyAttendance } from "../../../../../../server/domain/attendance/attendanceService";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "attendance.getMyAttendance",
  auth: "required",
  roles: ["EMPLOYEE"],
  query: myAttendanceQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const page = await getMyAttendance(rootPrisma, requireActor(actor), query);
    return { data: page.data, meta: page.meta };
  },
});
