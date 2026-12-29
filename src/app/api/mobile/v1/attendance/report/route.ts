import { reportQuerySchema } from "../../../../../../server/domain/attendance/attendanceSchemas";
import { getAttendanceReport } from "../../../../../../server/domain/attendance/attendanceService";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "attendance.getReport",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"],
  query: reportQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const result = await getAttendanceReport(
      rootPrisma,
      requireActor(actor),
      query,
    );
    return { data: result.data, meta: result.meta };
  },
});
