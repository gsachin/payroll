import {
  leaveTypeCreateSchema,
  leaveTypesQuerySchema,
} from "../../../../../server/domain/leave/leaveSchemas";
import {
  createLeaveType,
  listLeaveTypes,
} from "../../../../../server/domain/leave/leaveService";
import { requireActor } from "../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "leave.listLeaveTypes",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE", "VIEWER"],
  query: leaveTypesQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const page = await listLeaveTypes(rootPrisma, requireActor(actor), query);
    return { data: page.data, meta: page.meta };
  },
});

export const POST = createMobileRoute({
  action: "leave.createLeaveType",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  body: leaveTypeCreateSchema,
  handler: async ({ prisma, actor, body, requestId }) => {
    const result = await createLeaveType(prisma, requireActor(actor), body, {
      requestId,
    });
    return { data: result };
  },
});
