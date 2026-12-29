import { istToday } from "../policy/rules";
import type { Actor, Role } from "../../platform/auth";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError } from "../../platform/errors";

export type CapabilityEffect =
  | "allow"
  | "own"
  | "scope"
  | "read_only"
  | "step_up"
  | "deny";

export const CAPABILITY_IDS = [
  "auth.self",
  "admin.org",
  "overview.view",
  "people.view",
  "attendance.mark",
  "attendance.correct_pre_lock",
  "attendance.correct_post_lock",
  "requests.approve",
  "payroll.view",
  "payroll.mark_paid",
  "advances.manage",
  "invoices.view",
  "invoices.create_void",
  "payments.record_reverse",
  "settlement.exit",
  "accounts.archive_delete",
  "requests.self_service",
  "files.view_download",
  "policy.configure",
] as const;

export type CapabilityId = (typeof CAPABILITY_IDS)[number];

export type CapabilityMatrix = Readonly<
  Record<CapabilityId, Readonly<Record<Role, CapabilityEffect>>>
>;

export const CAPABILITY_MATRIX: CapabilityMatrix = {
  "auth.self": {
    SUPER_ADMIN: "allow",
    ADMIN: "allow",
    SUPERVISOR: "allow",
    EMPLOYEE: "allow",
    VIEWER: "allow",
  },
  "admin.org": {
    SUPER_ADMIN: "allow",
    ADMIN: "allow",
    SUPERVISOR: "deny",
    EMPLOYEE: "deny",
    VIEWER: "deny",
  },
  "overview.view": {
    SUPER_ADMIN: "allow",
    ADMIN: "allow",
    SUPERVISOR: "deny",
    EMPLOYEE: "deny",
    VIEWER: "read_only",
  },
  "people.view": {
    SUPER_ADMIN: "allow",
    ADMIN: "allow",
    SUPERVISOR: "scope",
    EMPLOYEE: "own",
    VIEWER: "read_only",
  },
  "attendance.mark": {
    SUPER_ADMIN: "allow",
    ADMIN: "allow",
    SUPERVISOR: "allow",
    EMPLOYEE: "deny",
    VIEWER: "deny",
  },
  "attendance.correct_pre_lock": {
    SUPER_ADMIN: "allow",
    ADMIN: "allow",
    SUPERVISOR: "allow",
    EMPLOYEE: "deny",
    VIEWER: "deny",
  },
  "attendance.correct_post_lock": {
    SUPER_ADMIN: "step_up",
    ADMIN: "step_up",
    SUPERVISOR: "deny",
    EMPLOYEE: "deny",
    VIEWER: "deny",
  },
  "requests.approve": {
    SUPER_ADMIN: "allow",
    ADMIN: "allow",
    SUPERVISOR: "scope",
    EMPLOYEE: "deny",
    VIEWER: "deny",
  },
  "payroll.view": {
    SUPER_ADMIN: "allow",
    ADMIN: "allow",
    SUPERVISOR: "scope",
    EMPLOYEE: "own",
    VIEWER: "read_only",
  },
  "payroll.mark_paid": {
    SUPER_ADMIN: "step_up",
    ADMIN: "step_up",
    SUPERVISOR: "deny",
    EMPLOYEE: "deny",
    VIEWER: "deny",
  },
  "advances.manage": {
    SUPER_ADMIN: "step_up",
    ADMIN: "step_up",
    SUPERVISOR: "deny",
    EMPLOYEE: "own",
    VIEWER: "deny",
  },
  "invoices.view": {
    SUPER_ADMIN: "allow",
    ADMIN: "allow",
    SUPERVISOR: "allow",
    EMPLOYEE: "deny",
    VIEWER: "read_only",
  },
  "invoices.create_void": {
    SUPER_ADMIN: "step_up",
    ADMIN: "step_up",
    SUPERVISOR: "deny",
    EMPLOYEE: "deny",
    VIEWER: "deny",
  },
  "payments.record_reverse": {
    SUPER_ADMIN: "step_up",
    ADMIN: "step_up",
    SUPERVISOR: "step_up",
    EMPLOYEE: "deny",
    VIEWER: "deny",
  },
  "settlement.exit": {
    SUPER_ADMIN: "step_up",
    ADMIN: "step_up",
    SUPERVISOR: "deny",
    EMPLOYEE: "own",
    VIEWER: "deny",
  },
  "accounts.archive_delete": {
    SUPER_ADMIN: "step_up",
    ADMIN: "step_up",
    SUPERVISOR: "deny",
    EMPLOYEE: "deny",
    VIEWER: "deny",
  },
  "requests.self_service": {
    SUPER_ADMIN: "own",
    ADMIN: "own",
    SUPERVISOR: "own",
    EMPLOYEE: "own",
    VIEWER: "deny",
  },
  "files.view_download": {
    SUPER_ADMIN: "scope",
    ADMIN: "scope",
    SUPERVISOR: "scope",
    EMPLOYEE: "own",
    VIEWER: "read_only",
  },
  "policy.configure": {
    SUPER_ADMIN: "allow",
    ADMIN: "allow",
    SUPERVISOR: "deny",
    EMPLOYEE: "deny",
    VIEWER: "deny",
  },
};

export const GATED_ACTIONS = [
  "resetPin",
  "updatePerson",
  "deleteTestPerson",
  "archivePerson",
  "exitPerson",
  "finaliseSettlement",
  "paySettlement",
  "lockPayRun",
  "voidPayRun",
  "payLine",
  "reversePayLine",
  "createAdjustment",
  "giveAdvance",
  "adjustAdvance",
  "createRecovery",
  "createInvoice",
  "voidInvoice",
  "recordPayment",
  "reversePayment",
  "createCreditNote",
  "createPolicyVersion",
] as const;

export type GatedAction = (typeof GATED_ACTIONS)[number];

const ADMIN_ROLES: readonly Role[] = ["SUPER_ADMIN", "ADMIN"];

/**
 * Actions that can carry a step-up grant but are intentionally not listed in
 * `GATED_ACTIONS`: they are not advertised through `GET /me/capabilities`
 * because the client can detect the precondition itself (for example the
 * `locked` flag on an attendance roster).
 */
export const STEP_UP_ONLY_ACTIONS = [
  "markAttendance",
  "correctDay",
  "createRequest",
] as const;

export type StepUpOnlyAction = (typeof STEP_UP_ONLY_ACTIONS)[number];

const GATED_ACTION_ROLES: Readonly<Record<GatedAction, readonly Role[]>> = {
  resetPin: ADMIN_ROLES,
  updatePerson: ADMIN_ROLES,
  deleteTestPerson: ADMIN_ROLES,
  archivePerson: ADMIN_ROLES,
  exitPerson: ADMIN_ROLES,
  finaliseSettlement: ADMIN_ROLES,
  paySettlement: ADMIN_ROLES,
  lockPayRun: ADMIN_ROLES,
  voidPayRun: ADMIN_ROLES,
  payLine: ADMIN_ROLES,
  reversePayLine: ADMIN_ROLES,
  createAdjustment: ADMIN_ROLES,
  giveAdvance: ADMIN_ROLES,
  adjustAdvance: ADMIN_ROLES,
  createRecovery: ADMIN_ROLES,
  createInvoice: ADMIN_ROLES,
  voidInvoice: ADMIN_ROLES,
  recordPayment: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR"],
  reversePayment: ADMIN_ROLES,
  createCreditNote: ADMIN_ROLES,
  createPolicyVersion: ADMIN_ROLES,
};

const GATED_ACTION_SET: ReadonlySet<string> = new Set(GATED_ACTIONS);

const STEP_UP_ONLY_ACTION_ROLES: Readonly<
  Record<StepUpOnlyAction, readonly Role[]>
> = {
  markAttendance: ADMIN_ROLES,
  correctDay: ADMIN_ROLES,
  createRequest: [
    "SUPER_ADMIN",
    "ADMIN",
    "SUPERVISOR",
    "EMPLOYEE",
  ],
};

const STEP_UP_ONLY_ACTION_SET: ReadonlySet<string> = new Set(
  STEP_UP_ONLY_ACTIONS,
);

export function isGatedAction(action: string): action is GatedAction {
  return GATED_ACTION_SET.has(action);
}

export function isStepUpOnlyAction(
  action: string,
): action is StepUpOnlyAction {
  return STEP_UP_ONLY_ACTION_SET.has(action);
}

export function actionAllowsRole(action: string, role: Role): boolean {
  if (isGatedAction(action)) {
    return GATED_ACTION_ROLES[action].includes(role);
  }
  if (isStepUpOnlyAction(action)) {
    return STEP_UP_ONLY_ACTION_ROLES[action].includes(role);
  }
  return false;
}

export function capabilitiesFor(role: Role): CapabilityId[] {
  return CAPABILITY_IDS.filter(
    (capability) => CAPABILITY_MATRIX[capability][role] !== "deny",
  );
}

export function gatedActionsFor(role: Role): GatedAction[] {
  return GATED_ACTIONS.filter((action) =>
    GATED_ACTION_ROLES[action].includes(role),
  );
}

export function hasCapability(role: Role, capability: CapabilityId): boolean {
  return CAPABILITY_MATRIX[capability][role] !== "deny";
}

export function requireCapability(
  actor: Actor,
  capability: CapabilityId,
): void {
  if (!hasCapability(actor.role, capability)) {
    throw new DomainError(
      "FORBIDDEN",
      "You do not have permission to perform this action.",
    );
  }
}

export async function resolvePolicyVersion(
  db: DbClient | TargetPrismaClient,
  orgId: string,
  now: Date = new Date(),
): Promise<string> {
  const client = db as TargetPrismaClient;
  const today = new Date(`${istToday(now)}T00:00:00.000Z`);
  const policy = await client.policy_config.findFirst({
    where: {
      org_id: orgId,
      project_id: null,
      effective_from: { lte: today },
    },
    orderBy: { version_no: "desc" },
    select: { version_no: true },
  });
  return policy ? `v${policy.version_no}` : "unversioned";
}
