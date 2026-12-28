import { uploadRequestSchema } from "../../../../../../server/domain/files/fileSchemas";
import { createUpload } from "../../../../../../server/domain/files/fileService";
import { requireActor } from "../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "file.createUpload",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE", "VIEWER"],
  idempotent: true,
  body: uploadRequestSchema,
  handler: async ({ prisma, actor, body, requestId }) => {
    const result = await createUpload(prisma, requireActor(actor), body, {
      requestId,
    });
    return { data: result };
  },
});
