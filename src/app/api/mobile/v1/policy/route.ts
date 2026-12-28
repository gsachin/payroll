import {
  getPolicyQuerySchema,
  policyInputSchema,
} from "../../../../../server/domain/policy/policySchemas";
import {
  createPolicyVersion,
  getPolicy,
} from "../../../../../server/domain/policy/policyService";
import { requireActor } from "../../../../../server/platform/auth";
import { createMobileRoute } from "../../../../../server/platform/runtime";

export const runtime = "nodejs";

export const GET = createMobileRoute({
  action: "policy.getPolicy",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  query: getPolicyQuerySchema,
  handler: async ({ rootPrisma, actor, query }) => {
    const result = await getPolicy(rootPrisma, requireActor(actor), query);
    return { data: result };
  },
});

export const POST = createMobileRoute({
  action: "policy.createPolicyVersion",
  auth: "required",
  roles: ["SUPER_ADMIN", "ADMIN"],
  idempotent: true,
  body: policyInputSchema,
  handler: async ({
    prisma,
    rootPrisma,
    actor,
    sessionId,
    body,
    request,
    requestId,
  }) => {
    const grant = request.headers.get("x-step-up-grant")?.trim() || null;
    const result = await createPolicyVersion(
      prisma,
      rootPrisma,
      requireActor(actor),
      sessionId,
      grant,
      body,
      { requestId },
    );
    return { data: result };
  },
});
