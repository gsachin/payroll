import { commitImport } from "../../../../../../../../server/domain/imports/importService";
import { commitImportParamsSchema } from "../../../../../../../../server/domain/imports/importSchemas";
import { requireActor } from "../../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "import.commitImport",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  params: commitImportParamsSchema,
  handler: async ({ prisma, rootPrisma, actor, params, requestId }) => {
    const result = await commitImport(
      prisma,
      rootPrisma,
      requireActor(actor),
      params,
      { requestId },
    );
    return { data: result };
  },
});
