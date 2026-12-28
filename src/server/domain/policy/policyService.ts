import type { Prisma } from "../../../generated/prisma-target/client";
import { requireCapability } from "../identity/capabilities";
import { consumeStepUpGrant } from "../identity/stepUpService";
import type { Actor } from "../../platform/auth";
import { writeAuditLog } from "../../platform/audit";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError } from "../../platform/errors";
import { DEFAULT_POLICY_SNAPSHOT, istToday } from "./rules";
import type { PolicyInput } from "./policySchemas";

export type PolicyDto = {
  readonly versionNo: number;
  readonly projectId?: string;
  readonly effectiveFrom: string;
  readonly rules: Record<string, unknown>;
};

export type ResolveEffectivePolicyOptions = {
  readonly projectId?: string | null;
  readonly onDate?: string | Date;
};

export type EffectivePolicyResolution = PolicyDto & {
  readonly source: "default" | "org" | "project";
};

type AnyDb = DbClient | TargetPrismaClient;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function defaultFractionMap(
  fractions: Readonly<Record<string, { numerator: number; denominator: number }>>,
): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const [status, fraction] of Object.entries(fractions)) {
    output[status] = {
      numerator: fraction.numerator,
      denominator: fraction.denominator,
    };
  }
  return output;
}

export function defaultPolicyRules(): Record<string, unknown> {
  return {
    payDayFractions: defaultFractionMap(DEFAULT_POLICY_SNAPSHOT.payDayFractions),
    billDayFractions: defaultFractionMap(DEFAULT_POLICY_SNAPSHOT.billDayFractions),
  };
}

function asRulesObject(value: unknown): Record<string, unknown> {
  return isPlainObject(value) ? cloneJson(value) : {};
}

export function mergePolicyRules(
  base: Record<string, unknown>,
  override: Record<string, unknown>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = cloneJson(base);
  for (const [key, value] of Object.entries(override)) {
    const current = merged[key];
    if (isPlainObject(current) && isPlainObject(value)) {
      merged[key] = mergePolicyRules(current, value);
    } else {
      merged[key] = cloneJson(value);
    }
  }
  return merged;
}

export function normalizePolicyRules(
  rules: Record<string, unknown>,
): Record<string, unknown> {
  return mergePolicyRules(defaultPolicyRules(), asRulesObject(rules));
}

function toDateOnly(value: string | Date | undefined, now: Date): Date {
  if (value === undefined) {
    return new Date(`${istToday(now)}T00:00:00.000Z`);
  }
  if (typeof value === "string") {
    return new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  }
  return new Date(
    Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()),
  );
}

function formatDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export async function resolveEffectivePolicy(
  db: AnyDb,
  orgId: string,
  options: ResolveEffectivePolicyOptions = {},
): Promise<EffectivePolicyResolution> {
  const now = new Date();
  const onDate = toDateOnly(options.onDate, now);
  const orgVersion = await db.policy_config.findFirst({
    where: {
      org_id: orgId,
      project_id: null,
      effective_from: { lte: onDate },
    },
    orderBy: { version_no: "desc" },
  });
  const orgRules = normalizePolicyRules(asRulesObject(orgVersion?.rules ?? {}));

  if (options.projectId) {
    const projectVersion = await db.policy_config.findFirst({
      where: {
        org_id: orgId,
        project_id: options.projectId,
        effective_from: { lte: onDate },
      },
      orderBy: { version_no: "desc" },
    });
    if (projectVersion) {
      return {
        source: "project",
        versionNo: projectVersion.version_no,
        projectId: options.projectId,
        effectiveFrom: formatDateOnly(projectVersion.effective_from),
        rules: mergePolicyRules(
          orgRules,
          asRulesObject(projectVersion.rules),
        ),
      };
    }
  }

  if (orgVersion) {
    return {
      source: "org",
      versionNo: orgVersion.version_no,
      effectiveFrom: formatDateOnly(orgVersion.effective_from),
      rules: orgRules,
    };
  }

  return {
    source: "default",
    versionNo: 0,
    effectiveFrom: istToday(now),
    rules: orgRules,
  };
}

export async function getPolicy(
  db: AnyDb,
  actor: Actor,
  options: { projectId?: string } = {},
): Promise<PolicyDto> {
  requireCapability(actor, "policy.configure");
  if (options.projectId) {
    const project = await db.project.findFirst({
      where: { id: options.projectId, org_id: actor.orgId },
      select: { id: true },
    });
    if (!project) {
      throw new DomainError("NOT_FOUND", "Project was not found.");
    }
  }
  const resolved = await resolveEffectivePolicy(db, actor.orgId, {
    projectId: options.projectId,
  });
  return {
    versionNo: resolved.versionNo,
    ...(options.projectId ? { projectId: options.projectId } : {}),
    effectiveFrom: resolved.effectiveFrom,
    rules: resolved.rules,
  };
}

export async function createPolicyVersion(
  tx: DbClient,
  rootPrisma: TargetPrismaClient,
  actor: Actor,
  sessionId: string | null,
  grantToken: string | null,
  input: PolicyInput,
  context: { requestId: string; now?: Date },
): Promise<PolicyDto> {
  requireCapability(actor, "policy.configure");
  if (!sessionId) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  const now = context.now ?? new Date();

  if (input.projectId) {
    const project = await tx.project.findFirst({
      where: { id: input.projectId, org_id: actor.orgId },
      select: { id: true },
    });
    if (!project) {
      throw new DomainError("NOT_FOUND", "Project was not found.");
    }
  }

  if (!grantToken) {
    await writeAuditLog(rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "policy.createVersion",
      entityType: "policy_config",
      entityId: input.projectId ?? null,
      result: "DENY",
      metadata: {
        reason: "step_up_required",
        projectId: input.projectId ?? null,
        effectiveFrom: input.effectiveFrom,
      },
      requestId: context.requestId,
    });
    throw new DomainError(
      "STEP_UP_REQUIRED",
      "A valid X-Step-Up-Grant header is required.",
    );
  }

  const resourceId = input.projectId ?? actor.orgId;
  await consumeStepUpGrant(tx, {
    sessionId,
    grant: grantToken,
    action: "createPolicyVersion",
    resourceId,
    orgId: actor.orgId,
    actorId: actor.id,
    requestId: context.requestId,
    now,
    onDeny: async (reason) => {
      await writeAuditLog(rootPrisma, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "stepUp.grant.consume",
        entityType: "step_up_grant",
        entityId: null,
        result: "DENY",
        metadata: {
          grantAction: "createPolicyVersion",
          reason,
        },
        requestId: context.requestId,
      });
    },
  });

  await tx.$queryRaw`
    SELECT pg_advisory_xact_lock(
      hashtextextended(${`${actor.orgId}:${input.projectId ?? "ORG"}`}, 0)
    ) IS NULL AS locked
  `;
  const latest = await tx.policy_config.findFirst({
    where: {
      org_id: actor.orgId,
      project_id: input.projectId ?? null,
    },
    orderBy: { version_no: "desc" },
    select: { version_no: true },
  });
  const versionNo = (latest?.version_no ?? 0) + 1;
  const effectiveFrom = new Date(`${input.effectiveFrom}T00:00:00.000Z`);
  const storedRules = input.projectId
    ? asRulesObject(input.rules)
    : normalizePolicyRules(asRulesObject(input.rules));

  const created = await tx.policy_config.create({
    data: {
      org_id: actor.orgId,
      project_id: input.projectId ?? null,
      version_no: versionNo,
      effective_from: effectiveFrom,
      rules: storedRules as Prisma.InputJsonValue,
      created_by: actor.id,
    },
  });

  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "policy.createVersion",
    entityType: "policy_config",
    entityId: created.id,
    result: "ALLOW",
    metadata: {
      versionNo,
      projectId: input.projectId ?? null,
      effectiveFrom: input.effectiveFrom,
    },
    requestId: context.requestId,
  });

  if (!input.projectId) {
    return {
      versionNo,
      effectiveFrom: input.effectiveFrom,
      rules: storedRules,
    };
  }

  const resolved = await resolveEffectivePolicy(tx, actor.orgId, {
    projectId: input.projectId,
    onDate: effectiveFrom,
  });
  return {
    versionNo,
    projectId: input.projectId,
    effectiveFrom: input.effectiveFrom,
    rules: resolved.rules,
  };
}
