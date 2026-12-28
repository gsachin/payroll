import {
  fileParamsSchema,
  finalizeUploadSchema,
} from "../../../../../../../server/domain/files/fileSchemas";
import { finalizeUpload } from "../../../../../../../server/domain/files/fileService";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "file.finalizeUpload",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE", "VIEWER"],
  idempotent: true,
  params: fileParamsSchema,
  body: finalizeUploadSchema,
  handler: async ({
    prisma,
    rootPrisma,
    actor,
    params,
    body,
    requestId,
  }) => {
    const result = await finalizeUpload(
      prisma,
      rootPrisma,
      requireActor(actor),
      params.id,
      body,
      { requestId },
    );
    return { data: result };
  },
});
