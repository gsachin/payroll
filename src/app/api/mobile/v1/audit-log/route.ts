import { auditLogQuerySchema } from "../../../../../server/domain/policy/policySchemas";
import { listAuditLog } from "../../../../../server/domain/audit/auditLogService";
import { requireActor } from "../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "audit.listAuditLog",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  query: auditLogQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const page = await listAuditLog(rootPrisma, requireActor(actor), query);
    return { data: page.data, meta: page.meta };
  },
});
