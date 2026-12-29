import {
  leaveTypeIdParamsSchema,
  leaveTypeUpdateSchema,
} from "../../../../../../server/domain/leave/leaveSchemas";
import { updateLeaveType } from "../../../../../../server/domain/leave/leaveService";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const PATCH = createMobileRoute({
  action: "leave.updateLeaveType",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  params: leaveTypeIdParamsSchema,
  body: leaveTypeUpdateSchema,
  handler: async ({ prisma, actor, params, body, requestId }) => {
    const result = await updateLeaveType(
      prisma,
      requireActor(actor),
      params.id,
      body,
      { requestId },
    );
    return { data: result };
  },
});
