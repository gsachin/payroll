import { previewImport } from "../../../../../../../server/domain/imports/importService";
import { previewImportSchema } from "../../../../../../../server/domain/imports/importSchemas";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "import.previewImport",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  body: previewImportSchema,
  handler: async ({ prisma, rootPrisma, actor, body, requestId }) => {
    const result = await previewImport(
      prisma,
      rootPrisma,
      requireActor(actor),
      body,
      { requestId },
    );
    return { data: result };
  },
});
