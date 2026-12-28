import { fileParamsSchema } from "../../../../../../../server/domain/files/fileSchemas";
import { createDownload } from "../../../../../../../server/domain/files/fileService";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "file.createDownload",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE", "VIEWER"],
  params: fileParamsSchema,
  handler: async ({ rootPrisma, actor, params, requestId }) => {
    const result = await createDownload(
      rootPrisma,
      requireActor(actor),
      params.id,
      { requestId },
    );
    return { data: result };
  },
});
