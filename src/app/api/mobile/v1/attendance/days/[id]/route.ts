import {
  correctReqSchema,
  dayIdParamsSchema,
} from "../../../../../../../server/domain/attendance/attendanceSchemas";
import { correctDay } from "../../../../../../../server/domain/attendance/attendanceService";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const PATCH = createMobileRoute({
  action: "attendance.correct",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR"],
  idempotent: true,
  params: dayIdParamsSchema,
  body: correctReqSchema,
  handler: async ({ prisma, actor, params, body, requestId, sessionId, request }) => {
    const result = await correctDay(
      prisma,
      requireActor(actor),
      params.id,
      body,
      {
        requestId,
        sessionId,
        stepUpGrant: request.headers.get("x-step-up-grant"),
      },
    );
    return { data: result };
  },
});
