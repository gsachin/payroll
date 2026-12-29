import {
  dayHistoryQuerySchema,
  dayIdParamsSchema,
} from "../../../../../../../../server/domain/attendance/attendanceSchemas";
import { getDayHistory } from "../../../../../../../../server/domain/attendance/attendanceService";
import { requireActor } from "../../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "attendance.getDayHistory",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR"],
  params: dayIdParamsSchema,
  query: dayHistoryQuerySchema,
  handler: async ({ rootPrisma, actor, params, query }) => {
    const result = await getDayHistory(
      rootPrisma,
      requireActor(actor),
      params.id,
      query,
    );
    return { data: result.data, meta: result.meta };
  },
});
