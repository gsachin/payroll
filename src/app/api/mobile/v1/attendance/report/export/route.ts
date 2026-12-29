import { exportReqSchema } from "../../../../../../../server/domain/attendance/attendanceSchemas";
import { exportAttendance } from "../../../../../../../server/domain/attendance/attendanceService";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "attendance.export",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"],
  idempotent: true,
  body: exportReqSchema,
  handler: async ({ prisma, actor, body, requestId }) => {
    const result = await exportAttendance(
      prisma,
      requireActor(actor),
      body,
      { requestId },
    );
    return { data: result };
  },
});
