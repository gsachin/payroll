import { getSettlement } from "../../../../../../server/domain/people/settlementService";
import { settlementIdParamsSchema } from "../../../../../../server/domain/people/settlementSchemas";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "settlement.get",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  params: settlementIdParamsSchema,
  handler: async ({ rootPrisma, actor, params }) => {
    const result = await getSettlement(
      rootPrisma,
      requireActor(actor),
      params.id,
    );
    return { data: result };
  },
});
