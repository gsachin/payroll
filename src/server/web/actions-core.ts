import { createHash } from "node:crypto";

import type { z } from "zod";

import type { Actor, Role } from "../platform/auth";
import type { TargetPrismaClient } from "../platform/db";
import {
  DomainError,
  fromZodError,
  mapError,
  type ErrorCode,
  type FieldError,
} from "../platform/errors";
import { login, logout, updatePreferences } from "../domain/identity/service";
import {
  loginSchema,
  pinSchema,
  preferencesSchema,
} from "../domain/identity/schemas";
import { setPin, stepUpVerify } from "../domain/identity/stepUpService";
import {
  archivePerson,
  createPerson,
  deleteTestPerson,
  updatePerson,
} from "../domain/people/peopleService";
import {
  archivePersonSchema,
  personCreateSchema,
  personIdParamsSchema,
  personUpdateSchema,
} from "../domain/people/peopleSchemas";
import { organizationUpdateSchema } from "../domain/policy/policySchemas";
import { updateOrganization } from "../domain/setup/organizationService";
import {
  clientCreateSchema,
  clientUpdateSchema,
  jobRoleCreateSchema,
  jobRoleUpdateSchema,
  placementCreateSchema,
  placementUpdateSchema,
  projectCreateSchema,
  projectUpdateSchema,
  setupIdParamsSchema,
} from "../domain/setup/setupSchemas";
import {
  createClient,
  createJobRole,
  createPlacement,
  createProject,
  updateClient,
  updateJobRole,
  updatePlacement,
  updateProject,
} from "../domain/setup/setupService";
import { commitImport, previewImport } from "../domain/imports/importService";
import { commitImportParamsSchema } from "../domain/imports/importSchemas";
import { uploadRequestSchema } from "../domain/files/fileSchemas";
import { createUpload, finalizeUpload } from "../domain/files/fileService";
import { resolveWebSession } from "./session-core";
import {
  batchBodySchema,
  correctReqSchema,
  dayIdParamsSchema,
  exportReqSchema,
} from "../domain/attendance/attendanceSchemas";
import {
  correctDay,
  exportAttendance,
  markAttendance,
} from "../domain/attendance/attendanceService";
import {
  draftPayRunReqSchema,
  lockPayRunReqSchema,
  payLineParamsSchema,
  payLineReqSchema,
  payRunParamsSchema,
  payrollExportReqSchema,
  reversePayLineReqSchema,
  adjustmentReqSchema,
  voidPayRunReqSchema,
} from "../domain/payroll/payrollSchemas";
import {
  createAdjustment,
  draftPayRun,
  exportPayroll,
  lockPayRun,
  payLine,
  reversePayLine,
  voidPayRun,
} from "../domain/payroll/payrollService";
import {
  advanceAdjustReqSchema,
  advanceParamsSchema,
  advanceReqSchema,
  recoveryReqSchema,
} from "../domain/payroll/advanceSchemas";
import {
  adjustAdvance,
  createRecovery,
  giveAdvance,
} from "../domain/payroll/advanceService";
import {
  requestCancelSchema,
  requestCreateSchema,
  requestDecisionSchema,
  requestIdParamsSchema,
  requestMessageBodySchema,
  SENSITIVE_PROFILE_CHANGE_FIELDS,
  timesheetSaveSchema,
} from "../domain/requests/requestSchemas";
import { saveTimesheet } from "../domain/timesheets/timesheetService";
import {
  createCreditNote,
  createInvoice,
  recordPayment,
  reversePayment,
  voidInvoice,
} from "../domain/billing/billingService";
import {
  creditNoteReqSchema,
  invoiceIdParamsSchema,
  invoicePaymentParamsSchema,
  invoiceReqSchema,
  paymentReqSchema,
  reversalReqSchema,
  voidInvoiceReqSchema,
} from "../domain/billing/billingSchemas";
import {
  addMessage,
  cancelRequest,
  createRequest,
  decideRequest,
} from "../domain/requests/requestService";
import {
  createLeaveType,
  updateLeaveType,
} from "../domain/leave/leaveService";
import {
  leaveTypeCreateSchema,
  leaveTypeIdParamsSchema,
  leaveTypeUpdateSchema,
} from "../domain/leave/leaveSchemas";
import { createPolicyVersion } from "../domain/policy/policyService";
import { policyInputSchema } from "../domain/policy/policySchemas";
import {
  exitReqSchema,
  moneyOutReqSchema,
  reasonReqSchema,
  settlementIdParamsSchema,
} from "../domain/people/settlementSchemas";
import {
  finaliseSettlement,
  paySettlement,
} from "../domain/people/settlementService";
import { exitPerson } from "../domain/people/peopleService";

const ADMIN_ROLES: readonly Role[] = ["SUPER_ADMIN", "ADMIN"];
const ATTENDANCE_MARK_ROLES: readonly Role[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
];
const ATTENDANCE_VIEW_ROLES: readonly Role[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "VIEWER",
];
const EMPLOYEE_ROLES: readonly Role[] = ["EMPLOYEE"];
const PAYMENT_RECORD_ROLES: readonly Role[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
];
const REQUEST_VIEW_ROLES: readonly Role[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "EMPLOYEE",
];
const REQUEST_DECIDE_ROLES: readonly Role[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
];
const SELF_SERVICE_ROLES: readonly Role[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "EMPLOYEE",
];

type WebStepUpAction =
  | "updatePerson"
  | "deleteTestPerson"
  | "archivePerson"
  | "exitPerson"
  | "finaliseSettlement"
  | "paySettlement"
  | "lockPayRun"
  | "voidPayRun"
  | "payLine"
  | "reversePayLine"
  | "createAdjustment"
  | "giveAdvance"
  | "adjustAdvance"
  | "createRecovery"
  | "markAttendance"
  | "correctDay"
  | "createInvoice"
  | "voidInvoice"
  | "recordPayment"
  | "reversePayment"
  | "createCreditNote"
  | "createPolicyVersion"
  | "createRequest";

export type ActionContext = {
  readonly prisma: TargetPrismaClient;
  readonly actor: Actor;
  readonly sessionId: string;
  readonly requestId: string;
  readonly ip: string;
};

export type ActionError = {
  readonly code: ErrorCode;
  readonly message: string;
  readonly fields?: readonly FieldError[];
  readonly details?: Record<string, unknown>;
};

export type ActionResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: ActionError };

export type LoginActionContext = {
  readonly requestId: string;
  readonly ip: string;
  readonly deviceId?: string;
  readonly deviceName?: string;
};

export type LoginActionInput = {
  readonly identifier: string;
  readonly password: string;
  readonly deviceId?: string;
  readonly deviceName?: string;
};

function parseInput<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw fromZodError(parsed.error);
  }
  return parsed.data;
}

function requireRoles(actor: Actor, roles: readonly Role[]): void {
  if (!roles.includes(actor.role)) {
    throw new DomainError(
      "FORBIDDEN",
      "You do not have permission to perform this action.",
    );
  }
}

async function execute<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    const domain = mapError(error);
    const mapped: {
      code: ErrorCode;
      message: string;
      fields?: readonly FieldError[];
      details?: Record<string, unknown>;
    } = {
      code: domain.code,
      message: domain.message,
    };
    const withOptionals = mapped as {
      fields?: readonly FieldError[];
      details?: Record<string, unknown>;
    };
    if (domain.fields) withOptionals.fields = domain.fields;
    if (domain.details) withOptionals.details = domain.details;
    return { ok: false, error: mapped };
  }
}

async function stepUpGrant(
  ctx: ActionContext,
  action: WebStepUpAction,
  resourceId: string | undefined,
  pin: string | undefined,
): Promise<string | null> {
  if (pin === undefined || pin.trim().length === 0) {
    return null;
  }
  const grant = await stepUpVerify(
    ctx.prisma,
    ctx.actor,
    ctx.sessionId,
    {
      action,
      ...(resourceId !== undefined ? { resourceId } : {}),
      pin: pin.trim(),
    },
    { requestId: ctx.requestId },
  );
  return grant.grant;
}

export async function webLoginActionCore(
  prisma: TargetPrismaClient,
  rawInput: LoginActionInput,
  context: LoginActionContext,
): Promise<ActionResult<{ tokens: Awaited<ReturnType<typeof login>> }>> {
  return execute(async () => {
    const body = parseInput(loginSchema, {
      identifier: rawInput.identifier,
      password: rawInput.password,
      deviceId: rawInput.deviceId ?? context.deviceId ?? "web",
      ...(rawInput.deviceName ?? context.deviceName
        ? { deviceName: rawInput.deviceName ?? context.deviceName }
        : {}),
      sharedDevice: false,
    });
    const tokens = await login(prisma, body, {
      requestId: context.requestId,
      ip: context.ip,
    });
    return { tokens };
  });
}

export async function webLogoutActionCore(
  prisma: TargetPrismaClient,
  token: string | null | undefined,
  context: { requestId: string; ip: string },
): Promise<ActionResult<{ ok: true }>> {
  return execute(async () => {
    const session = await resolveWebSession(prisma, token);
    if (!session) {
      throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
    }
    const result = await logout(prisma, session.actor, session.sessionId, {
      requestId: context.requestId,
      ip: context.ip,
    });
    return result;
  });
}

export async function setPinActionCore(
  ctx: ActionContext,
  input: { password: string; pin: string },
): Promise<ActionResult<{ ok: true }>> {
  return execute(async () => {
    const body = parseInput(pinSchema, input);
    return setPin(ctx.prisma, ctx.actor, body, { requestId: ctx.requestId });
  });
}

export async function updatePreferencesCore(
  ctx: ActionContext,
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof updatePreferences>>>> {
  return execute(async () => {
    const body = parseInput(preferencesSchema, input);
    return ctx.prisma.$transaction((tx) =>
      updatePreferences(tx, ctx.actor, body, { requestId: ctx.requestId }),
    );
  });
}

export async function updateOrganizationCore(
  ctx: ActionContext,
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof updateOrganization>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const body = parseInput(organizationUpdateSchema, input);
    return ctx.prisma.$transaction((tx) =>
      updateOrganization(tx, ctx.actor, body, { requestId: ctx.requestId }),
    );
  });
}

export async function createPersonCore(
  ctx: ActionContext,
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof createPerson>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const body = parseInput(personCreateSchema, input);
    return ctx.prisma.$transaction((tx) =>
      createPerson(tx, ctx.actor, body, { requestId: ctx.requestId }),
    );
  });
}

export async function updatePersonCore(
  ctx: ActionContext,
  id: string,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof updatePerson>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const personId = parseInput(personIdParamsSchema, { id }).id;
    const body = parseInput(personUpdateSchema, input);
    const grant = await stepUpGrant(ctx, "updatePerson", personId, pin);
    return ctx.prisma.$transaction((tx) =>
      updatePerson(
        tx,
        ctx.prisma,
        ctx.actor,
        ctx.sessionId,
        personId,
        grant,
        body,
        { requestId: ctx.requestId },
      ),
    );
  });
}

export async function archivePersonCore(
  ctx: ActionContext,
  id: string,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof archivePerson>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const personId = parseInput(personIdParamsSchema, { id }).id;
    const body = parseInput(archivePersonSchema, input);
    const grant = await stepUpGrant(ctx, "archivePerson", personId, pin);
    return ctx.prisma.$transaction((tx) =>
      archivePerson(
        tx,
        ctx.prisma,
        ctx.actor,
        ctx.sessionId,
        personId,
        grant,
        body,
        { requestId: ctx.requestId },
      ),
    );
  });
}

export async function deleteTestPersonCore(
  ctx: ActionContext,
  id: string,
  pin?: string,
): Promise<ActionResult<{ ok: true }>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const personId = parseInput(personIdParamsSchema, { id }).id;
    const grant = await stepUpGrant(ctx, "deleteTestPerson", personId, pin);
    return ctx.prisma.$transaction((tx) =>
      deleteTestPerson(
        tx,
        ctx.prisma,
        ctx.actor,
        ctx.sessionId,
        personId,
        grant,
        { requestId: ctx.requestId },
      ),
    );
  });
}

export async function uploadImportActionCore(
  ctx: ActionContext,
  input: { fileName: string; contentType: string; bytes: Uint8Array },
): Promise<
  ActionResult<{
    preview: Awaited<ReturnType<typeof previewImport>>;
    fileId: string;
  }>
> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const bytes = Buffer.from(input.bytes);
    const uploadInput = parseInput(uploadRequestSchema, {
      kind: "IMPORT",
      fileName: input.fileName,
      contentType: input.contentType,
      sizeBytes: bytes.length,
    });
    const upload = await ctx.prisma.$transaction((tx) =>
      createUpload(tx, ctx.actor, uploadInput, {
        requestId: ctx.requestId,
      }),
    );
    const putResponse = await fetch(upload.uploadUrl, {
      method: "PUT",
      headers: { "content-type": uploadInput.contentType },
      body: bytes,
    });
    if (!putResponse.ok) {
      throw new DomainError(
        "BUSINESS_RULE",
        `Upload failed with status ${putResponse.status}.`,
      );
    }
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    await ctx.prisma.$transaction((tx) =>
      finalizeUpload(
        tx,
        ctx.prisma,
        ctx.actor,
        upload.fileId,
        { sha256 },
        { requestId: ctx.requestId },
      ),
    );
    const preview = await ctx.prisma.$transaction((tx) =>
      previewImport(
        tx,
        ctx.prisma,
        ctx.actor,
        { fileId: upload.fileId },
        { requestId: ctx.requestId },
      ),
    );
    return { preview, fileId: upload.fileId };
  });
}

export async function commitImportActionCore(
  ctx: ActionContext,
  batchId: string,
): Promise<ActionResult<Awaited<ReturnType<typeof commitImport>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const params = parseInput(commitImportParamsSchema, { batchId });
    return ctx.prisma.$transaction((tx) =>
      commitImport(tx, ctx.prisma, ctx.actor, params, {
        requestId: ctx.requestId,
      }),
    );
  });
}

export async function createClientCore(
  ctx: ActionContext,
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof createClient>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const body = parseInput(clientCreateSchema, input);
    return ctx.prisma.$transaction((tx) =>
      createClient(tx, ctx.actor, body, { requestId: ctx.requestId }),
    );
  });
}

export async function updateClientCore(
  ctx: ActionContext,
  id: string,
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof updateClient>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const clientId = parseInput(setupIdParamsSchema, { id }).id;
    const body = parseInput(clientUpdateSchema, input);
    return ctx.prisma.$transaction((tx) =>
      updateClient(tx, ctx.actor, clientId, body, {
        requestId: ctx.requestId,
      }),
    );
  });
}

export async function createProjectCore(
  ctx: ActionContext,
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof createProject>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const body = parseInput(projectCreateSchema, input);
    return ctx.prisma.$transaction((tx) =>
      createProject(tx, ctx.actor, body, { requestId: ctx.requestId }),
    );
  });
}

export async function updateProjectCore(
  ctx: ActionContext,
  id: string,
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof updateProject>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const projectId = parseInput(setupIdParamsSchema, { id }).id;
    const body = parseInput(projectUpdateSchema, input);
    return ctx.prisma.$transaction((tx) =>
      updateProject(tx, ctx.actor, projectId, body, {
        requestId: ctx.requestId,
      }),
    );
  });
}

export async function createJobRoleCore(
  ctx: ActionContext,
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof createJobRole>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const body = parseInput(jobRoleCreateSchema, input);
    return ctx.prisma.$transaction((tx) =>
      createJobRole(tx, ctx.actor, body, { requestId: ctx.requestId }),
    );
  });
}

export async function updateJobRoleCore(
  ctx: ActionContext,
  id: string,
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof updateJobRole>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const roleId = parseInput(setupIdParamsSchema, { id }).id;
    const body = parseInput(jobRoleUpdateSchema, input);
    return ctx.prisma.$transaction((tx) =>
      updateJobRole(tx, ctx.actor, roleId, body, {
        requestId: ctx.requestId,
      }),
    );
  });
}

export async function createPlacementCore(
  ctx: ActionContext,
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof createPlacement>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const body = parseInput(placementCreateSchema, input);
    return ctx.prisma.$transaction((tx) =>
      createPlacement(tx, ctx.actor, body, { requestId: ctx.requestId }),
    );
  });
}

export async function updatePlacementCore(
  ctx: ActionContext,
  id: string,
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof updatePlacement>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const placementId = parseInput(setupIdParamsSchema, { id }).id;
    const body = parseInput(placementUpdateSchema, input);
    return ctx.prisma.$transaction((tx) =>
      updatePlacement(tx, ctx.actor, placementId, body, {
        requestId: ctx.requestId,
      }),
    );
  });
}

export async function markAttendanceCore(
  ctx: ActionContext,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof markAttendance>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ATTENDANCE_MARK_ROLES);
    const body = parseInput(batchBodySchema, input);
    const grant = await stepUpGrant(
      ctx,
      "markAttendance",
      body.projectId,
      pin,
    );
    return ctx.prisma.$transaction((tx) =>
      markAttendance(tx, ctx.actor, body, {
        requestId: ctx.requestId,
        sessionId: ctx.sessionId,
        stepUpGrant: grant,
      }),
    );
  });
}

export async function correctDayCore(
  ctx: ActionContext,
  id: string,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof correctDay>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ATTENDANCE_MARK_ROLES);
    const params = parseInput(dayIdParamsSchema, { id });
    const body = parseInput(correctReqSchema, input);
    const grant = await stepUpGrant(ctx, "correctDay", params.id, pin);
    return ctx.prisma.$transaction((tx) =>
      correctDay(tx, ctx.actor, params.id, body, {
        requestId: ctx.requestId,
        sessionId: ctx.sessionId,
        stepUpGrant: grant,
      }),
    );
  });
}

export async function exportAttendanceCore(
  ctx: ActionContext,
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof exportAttendance>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ATTENDANCE_VIEW_ROLES);
    const body = parseInput(exportReqSchema, input);
    return ctx.prisma.$transaction((tx) =>
      exportAttendance(tx, ctx.actor, body, { requestId: ctx.requestId }),
    );
  });
}

export async function saveTimesheetCore(
  ctx: ActionContext,
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof saveTimesheet>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, EMPLOYEE_ROLES);
    const body = parseInput(timesheetSaveSchema, input);
    return ctx.prisma.$transaction((tx) =>
      saveTimesheet(tx, ctx.actor, body, { requestId: ctx.requestId }),
    );
  });
}

export async function exportPayrollCore(
  ctx: ActionContext,
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof exportPayroll>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ATTENDANCE_VIEW_ROLES);
    const body = parseInput(payrollExportReqSchema, input);
    return ctx.prisma.$transaction((tx) =>
      exportPayroll(tx, ctx.actor, body, { requestId: ctx.requestId }),
    );
  });
}

export async function draftPayRunCore(
  ctx: ActionContext,
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof draftPayRun>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const body = parseInput(draftPayRunReqSchema, input);
    return ctx.prisma.$transaction((tx) =>
      draftPayRun(tx, ctx.actor, body, { requestId: ctx.requestId }),
    );
  });
}

export async function lockPayRunCore(
  ctx: ActionContext,
  id: string,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof lockPayRun>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const params = parseInput(payRunParamsSchema, { id });
    const body = parseInput(lockPayRunReqSchema, input);
    const grant = await stepUpGrant(ctx, "lockPayRun", params.id, pin);
    return ctx.prisma.$transaction((tx) =>
      lockPayRun(tx, ctx.actor, params.id, body, {
        requestId: ctx.requestId,
        sessionId: ctx.sessionId,
        stepUpGrant: grant,
        rootPrisma: ctx.prisma,
      }),
    );
  });
}

export async function voidPayRunCore(
  ctx: ActionContext,
  id: string,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof voidPayRun>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const params = parseInput(payRunParamsSchema, { id });
    const body = parseInput(voidPayRunReqSchema, input);
    const grant = await stepUpGrant(ctx, "voidPayRun", params.id, pin);
    return ctx.prisma.$transaction((tx) =>
      voidPayRun(tx, ctx.actor, params.id, body, {
        requestId: ctx.requestId,
        sessionId: ctx.sessionId,
        stepUpGrant: grant,
        rootPrisma: ctx.prisma,
      }),
    );
  });
}

export async function payLineCore(
  ctx: ActionContext,
  id: string,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof payLine>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const params = parseInput(payLineParamsSchema, { id });
    const body = parseInput(payLineReqSchema, input);
    const grant = await stepUpGrant(ctx, "payLine", params.id, pin);
    return ctx.prisma.$transaction((tx) =>
      payLine(tx, ctx.actor, params.id, body, {
        requestId: ctx.requestId,
        sessionId: ctx.sessionId,
        stepUpGrant: grant,
        rootPrisma: ctx.prisma,
      }),
    );
  });
}

export async function reversePayLineCore(
  ctx: ActionContext,
  id: string,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof reversePayLine>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const params = parseInput(payLineParamsSchema, { id });
    const body = parseInput(reversePayLineReqSchema, input);
    const grant = await stepUpGrant(ctx, "reversePayLine", params.id, pin);
    return ctx.prisma.$transaction((tx) =>
      reversePayLine(tx, ctx.actor, params.id, body, {
        requestId: ctx.requestId,
        sessionId: ctx.sessionId,
        stepUpGrant: grant,
        rootPrisma: ctx.prisma,
      }),
    );
  });
}

export async function createAdjustmentCore(
  ctx: ActionContext,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof createAdjustment>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const body = parseInput(adjustmentReqSchema, input);
    const grant = await stepUpGrant(
      ctx,
      "createAdjustment",
      body.employeeId,
      pin,
    );
    return ctx.prisma.$transaction((tx) =>
      createAdjustment(tx, ctx.actor, body, {
        requestId: ctx.requestId,
        sessionId: ctx.sessionId,
        stepUpGrant: grant,
        rootPrisma: ctx.prisma,
      }),
    );
  });
}

export async function giveAdvanceCore(
  ctx: ActionContext,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof giveAdvance>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const body = parseInput(advanceReqSchema, input);
    const grant = await stepUpGrant(ctx, "giveAdvance", undefined, pin);
    return ctx.prisma.$transaction((tx) =>
      giveAdvance(tx, ctx.actor, body, {
        requestId: ctx.requestId,
        sessionId: ctx.sessionId,
        stepUpGrant: grant,
        rootPrisma: ctx.prisma,
      }),
    );
  });
}

export async function adjustAdvanceCore(
  ctx: ActionContext,
  id: string,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof adjustAdvance>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const params = parseInput(advanceParamsSchema, { id });
    const body = parseInput(advanceAdjustReqSchema, input);
    const grant = await stepUpGrant(ctx, "adjustAdvance", params.id, pin);
    return ctx.prisma.$transaction((tx) =>
      adjustAdvance(tx, ctx.actor, params.id, body, {
        requestId: ctx.requestId,
        sessionId: ctx.sessionId,
        stepUpGrant: grant,
        rootPrisma: ctx.prisma,
      }),
    );
  });
}

export async function createRecoveryCore(
  ctx: ActionContext,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof createRecovery>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const body = parseInput(recoveryReqSchema, input);
    const grant = await stepUpGrant(ctx, "createRecovery", undefined, pin);
    return ctx.prisma.$transaction((tx) =>
      createRecovery(tx, ctx.actor, body, {
        requestId: ctx.requestId,
        sessionId: ctx.sessionId,
        stepUpGrant: grant,
        rootPrisma: ctx.prisma,
      }),
    );
  });
}

export async function exitPersonCore(
  ctx: ActionContext,
  id: string,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof exitPerson>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const params = parseInput(personIdParamsSchema, { id });
    const body = parseInput(exitReqSchema, input);
    const grant = await stepUpGrant(ctx, "exitPerson", params.id, pin);
    return ctx.prisma.$transaction((tx) =>
      exitPerson(
        tx,
        ctx.prisma,
        ctx.actor,
        ctx.sessionId,
        params.id,
        grant,
        body,
        { requestId: ctx.requestId },
      ),
    );
  });
}

export async function finaliseSettlementCore(
  ctx: ActionContext,
  id: string,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof finaliseSettlement>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const params = parseInput(settlementIdParamsSchema, { id });
    const body = parseInput(reasonReqSchema, input);
    const grant = await stepUpGrant(
      ctx,
      "finaliseSettlement",
      params.id,
      pin,
    );
    return ctx.prisma.$transaction((tx) =>
      finaliseSettlement(tx, ctx.actor, params.id, body, {
        requestId: ctx.requestId,
        sessionId: ctx.sessionId,
        stepUpGrant: grant,
        rootPrisma: ctx.prisma,
      }),
    );
  });
}

export async function paySettlementCore(
  ctx: ActionContext,
  id: string,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof paySettlement>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const params = parseInput(settlementIdParamsSchema, { id });
    const body = parseInput(moneyOutReqSchema, input);
    const grant = await stepUpGrant(ctx, "paySettlement", params.id, pin);
    return ctx.prisma.$transaction((tx) =>
      paySettlement(tx, ctx.actor, params.id, body, {
        requestId: ctx.requestId,
        sessionId: ctx.sessionId,
        stepUpGrant: grant,
        rootPrisma: ctx.prisma,
      }),
    );
  });
}

export async function createInvoiceCore(
  ctx: ActionContext,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof createInvoice>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const body = parseInput(invoiceReqSchema, input);
    const grant = await stepUpGrant(ctx, "createInvoice", body.projectId, pin);
    return ctx.prisma.$transaction((tx) =>
      createInvoice(tx, ctx.actor, body, {
        requestId: ctx.requestId,
        sessionId: ctx.sessionId,
        stepUpGrant: grant,
        rootPrisma: ctx.prisma,
      }),
    );
  });
}

export async function voidInvoiceCore(
  ctx: ActionContext,
  id: string,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof voidInvoice>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const params = parseInput(invoiceIdParamsSchema, { id });
    const body = parseInput(voidInvoiceReqSchema, input);
    const grant = await stepUpGrant(ctx, "voidInvoice", params.id, pin);
    return ctx.prisma.$transaction((tx) =>
      voidInvoice(tx, ctx.actor, params.id, body, {
        requestId: ctx.requestId,
        sessionId: ctx.sessionId,
        stepUpGrant: grant,
        rootPrisma: ctx.prisma,
      }),
    );
  });
}

export async function recordPaymentCore(
  ctx: ActionContext,
  invoiceId: string,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof recordPayment>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, PAYMENT_RECORD_ROLES);
    const params = parseInput(invoiceIdParamsSchema, { id: invoiceId });
    const body = parseInput(paymentReqSchema, input);
    const grant = await stepUpGrant(ctx, "recordPayment", params.id, pin);
    return ctx.prisma.$transaction((tx) =>
      recordPayment(tx, ctx.actor, params.id, body, {
        requestId: ctx.requestId,
        sessionId: ctx.sessionId,
        stepUpGrant: grant,
        rootPrisma: ctx.prisma,
      }),
    );
  });
}

export async function reversePaymentCore(
  ctx: ActionContext,
  invoiceId: string,
  paymentId: string,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof reversePayment>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const params = parseInput(invoicePaymentParamsSchema, {
      id: invoiceId,
      paymentId,
    });
    const body = parseInput(reversalReqSchema, input);
    const grant = await stepUpGrant(ctx, "reversePayment", params.id, pin);
    return ctx.prisma.$transaction((tx) =>
      reversePayment(tx, ctx.actor, params.id, params.paymentId, body, {
        requestId: ctx.requestId,
        sessionId: ctx.sessionId,
        stepUpGrant: grant,
        rootPrisma: ctx.prisma,
      }),
    );
  });
}

export async function createCreditNoteCore(
  ctx: ActionContext,
  invoiceId: string,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof createCreditNote>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const params = parseInput(invoiceIdParamsSchema, { id: invoiceId });
    const body = parseInput(creditNoteReqSchema, input);
    const grant = await stepUpGrant(ctx, "createCreditNote", params.id, pin);
    return ctx.prisma.$transaction((tx) =>
      createCreditNote(tx, ctx.actor, params.id, body, {
        requestId: ctx.requestId,
        sessionId: ctx.sessionId,
        stepUpGrant: grant,
        rootPrisma: ctx.prisma,
      }),
    );
  });
}

export async function createRequestCore(
  ctx: ActionContext,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof createRequest>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, REQUEST_VIEW_ROLES);
    const body = parseInput(requestCreateSchema, input);
    const sensitiveProfileChange =
      body.type === "PROFILE_CHANGE" &&
      Object.keys(body.changes ?? {}).some((field) =>
        SENSITIVE_PROFILE_CHANGE_FIELDS.has(field),
      );
    const grant = sensitiveProfileChange
      ? await stepUpGrant(ctx, "createRequest", ctx.actor.id, pin)
      : null;
    return ctx.prisma.$transaction((tx) =>
      createRequest(tx, ctx.prisma, ctx.actor, ctx.sessionId, grant, body, {
        requestId: ctx.requestId,
      }),
    );
  });
}

export async function addRequestMessageCore(
  ctx: ActionContext,
  id: string,
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof addMessage>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, REQUEST_VIEW_ROLES);
    const params = parseInput(requestIdParamsSchema, { id });
    const body = parseInput(requestMessageBodySchema, input);
    return ctx.prisma.$transaction((tx) =>
      addMessage(tx, ctx.prisma, ctx.actor, params.id, body, {
        requestId: ctx.requestId,
      }),
    );
  });
}

export async function decideRequestCore(
  ctx: ActionContext,
  id: string,
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof decideRequest>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, REQUEST_DECIDE_ROLES);
    const params = parseInput(requestIdParamsSchema, { id });
    const body = parseInput(requestDecisionSchema, input);
    return ctx.prisma.$transaction((tx) =>
      decideRequest(tx, ctx.prisma, ctx.actor, params.id, body, {
        requestId: ctx.requestId,
      }),
    );
  });
}

export async function cancelRequestCore(
  ctx: ActionContext,
  id: string,
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof cancelRequest>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, REQUEST_VIEW_ROLES);
    const params = parseInput(requestIdParamsSchema, { id });
    const body = parseInput(requestCancelSchema, input);
    return ctx.prisma.$transaction((tx) =>
      cancelRequest(tx, ctx.prisma, ctx.actor, params.id, body, {
        requestId: ctx.requestId,
      }),
    );
  });
}

export async function createLeaveTypeCore(
  ctx: ActionContext,
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof createLeaveType>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const body = parseInput(leaveTypeCreateSchema, input);
    return ctx.prisma.$transaction((tx) =>
      createLeaveType(tx, ctx.actor, body, { requestId: ctx.requestId }),
    );
  });
}

export async function updateLeaveTypeCore(
  ctx: ActionContext,
  id: string,
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof updateLeaveType>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const params = parseInput(leaveTypeIdParamsSchema, { id });
    const body = parseInput(leaveTypeUpdateSchema, input);
    return ctx.prisma.$transaction((tx) =>
      updateLeaveType(tx, ctx.actor, params.id, body, {
        requestId: ctx.requestId,
      }),
    );
  });
}

export async function createPolicyVersionCore(
  ctx: ActionContext,
  input: unknown,
  pin?: string,
): Promise<ActionResult<Awaited<ReturnType<typeof createPolicyVersion>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, ADMIN_ROLES);
    const body = parseInput(policyInputSchema, input);
    const resourceId = body.projectId ?? ctx.actor.orgId;
    const grant = await stepUpGrant(
      ctx,
      "createPolicyVersion",
      resourceId,
      pin,
    );
    return ctx.prisma.$transaction((tx) =>
      createPolicyVersion(
        tx,
        ctx.prisma,
        ctx.actor,
        ctx.sessionId,
        grant,
        body,
        { requestId: ctx.requestId },
      ),
    );
  });
}

export async function uploadReceiptCore(
  ctx: ActionContext,
  input: { fileName: string; contentType: string; bytes: Uint8Array },
): Promise<ActionResult<Awaited<ReturnType<typeof finalizeUpload>>>> {
  return execute(async () => {
    requireRoles(ctx.actor, SELF_SERVICE_ROLES);
    const bytes = Buffer.from(input.bytes);
    const uploadInput = parseInput(uploadRequestSchema, {
      kind: "RECEIPT",
      fileName: input.fileName,
      contentType: input.contentType,
      sizeBytes: bytes.length,
    });
    const upload = await ctx.prisma.$transaction((tx) =>
      createUpload(tx, ctx.actor, uploadInput, { requestId: ctx.requestId }),
    );
    const putResponse = await fetch(upload.uploadUrl, {
      method: "PUT",
      headers: { "content-type": uploadInput.contentType },
      body: bytes,
    });
    if (!putResponse.ok) {
      throw new DomainError(
        "BUSINESS_RULE",
        `Upload failed with status ${putResponse.status}.`,
      );
    }
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    return ctx.prisma.$transaction((tx) =>
      finalizeUpload(
        tx,
        ctx.prisma,
        ctx.actor,
        upload.fileId,
        { sha256 },
        { requestId: ctx.requestId },
      ),
    );
  });
}
