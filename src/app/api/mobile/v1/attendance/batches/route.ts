import { batchBodySchema } from "../../../../../../server/domain/attendance/attendanceSchemas";
import { markAttendance } from "../../../../../../server/domain/attendance/attendanceService";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "attendance.mark",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR"],
  idempotent: true,
  body: batchBodySchema,
  handler: async ({ prisma, actor, body, requestId, sessionId, request }) => {
    const result = await markAttendance(prisma, requireActor(actor), body, {
      requestId,
      sessionId,
      stepUpGrant: request.headers.get("x-step-up-grant"),
    });
    return { data: result };
  },
});
