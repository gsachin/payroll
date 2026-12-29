import { draftPayRun, listPayRuns } from "../../../../../../server/domain/payroll/payrollService";
import {
  draftPayRunReqSchema,
  payRunsQuerySchema,
} from "../../../../../../server/domain/payroll/payrollSchemas";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "payroll.listRuns",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  query: payRunsQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const result = await listPayRuns(rootPrisma, requireActor(actor), query);
    return { data: result.data, meta: result.meta };
  },
});

export const POST = createMobileRoute({
  action: "payroll.draft",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  body: draftPayRunReqSchema,
  handler: async ({ prisma, actor, body, requestId }) => {
    const result = await draftPayRun(prisma, requireActor(actor), body, {
      requestId,
    });
    return { data: result };
  },
});
