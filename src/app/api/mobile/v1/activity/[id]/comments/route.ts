import {
  activityIdParamsSchema,
  commentBodySchema,
} from "../../../../../../../server/domain/activity/activitySchemas";
import { commentActivity } from "../../../../../../../server/domain/activity/activityService";
import { requireActor } from "../../../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const POST = createMobileRoute({
  action: "activity.comment",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE", "VIEWER"],
  idempotent: true,
  params: activityIdParamsSchema,
  body: commentBodySchema,
  handler: async ({ prisma, actor, params, body, requestId }) => {
    const result = await commentActivity(
      prisma,
      requireActor(actor),
      params.id,
      body,
      { requestId },
    );
    return { data: result };
  },
});
