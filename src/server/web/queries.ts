import type { z } from "zod";

import type { Actor, Role } from "../platform/auth";
import type { TargetPrismaClient } from "../platform/db";
import { DomainError, fromZodError } from "../platform/errors";
import { getMe } from "../domain/identity/service";
import { getOrganization } from "../domain/setup/organizationService";
import {
  getPerson,
  listPeople,
} from "../domain/people/peopleService";
import {
  listPeopleQuerySchema,
  personIdParamsSchema,
} from "../domain/people/peopleSchemas";
import {
  listClients,
  listJobRoles,
  listPlacements,
  listProjects,
} from "../domain/setup/setupService";
import {
  listSetupQuerySchema,
  placementListQuerySchema,
} from "../domain/setup/setupSchemas";
import {
  dayHistoryQuerySchema,
  dayIdParamsSchema,
  myAttendanceQuerySchema,
  reportQuerySchema,
  rosterQuerySchema,
} from "../domain/attendance/attendanceSchemas";
import {
  getAttendanceReport,
  getDayHistory,
  getMyAttendance,
  getRoster,
} from "../domain/attendance/attendanceService";
import {
  listMyPayslips,
  getMyPayslip,
  getPayRun,
  getPayrollSummary,
  listAdjustments,
  listPayRuns,
} from "../domain/payroll/payrollService";
import {
  adjustmentsQuerySchema,
  myPayslipsQuerySchema,
  payLineParamsSchema,
  payRunParamsSchema,
  payRunsQuerySchema,
  payrollSummaryQuerySchema,
} from "../domain/payroll/payrollSchemas";
import {
  listAdvances,
  listMyAdvances,
  listRecoveries,
} from "../domain/payroll/advanceService";
import { advanceListQuerySchema } from "../domain/payroll/advanceSchemas";
import { getTimesheet } from "../domain/timesheets/timesheetService";
import { timesheetIdParamsSchema } from "../domain/requests/requestSchemas";
import { getSettlement } from "../domain/people/settlementService";
import { settlementIdParamsSchema } from "../domain/people/settlementSchemas";
import {
  getInvoice,
  listInvoices,
  listPayments,
  previewInvoice,
} from "../domain/billing/billingService";
import {
  invoiceIdParamsSchema,
  invoicePreviewQuerySchema,
  invoicesQuerySchema,
  paymentsQuerySchema,
} from "../domain/billing/billingSchemas";
import {
  getLeaveBalances,
  listLeaveTypes,
} from "../domain/leave/leaveService";
import {
  leaveBalancesQuerySchema,
  leaveTypesQuerySchema,
} from "../domain/leave/leaveSchemas";
import {
  getPolicy,
} from "../domain/policy/policyService";
import {
  auditLogQuerySchema,
  getPolicyQuerySchema,
} from "../domain/policy/policySchemas";
import { listAuditLog } from "../domain/audit/auditLogService";
import {
  getRequest,
  listRequests,
} from "../domain/requests/requestService";
import {
  requestIdParamsSchema,
  requestListQuerySchema,
} from "../domain/requests/requestSchemas";

const PEOPLE_VIEW_ROLES: readonly Role[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "VIEWER",
];
const CLIENT_VIEW_ROLES: readonly Role[] = ["SUPER_ADMIN", "ADMIN", "VIEWER"];
const PROJECT_VIEW_ROLES: readonly Role[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "VIEWER",
];
const JOB_ROLE_VIEW_ROLES: readonly Role[] = ["SUPER_ADMIN", "ADMIN"];
const PLACEMENT_VIEW_ROLES: readonly Role[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
];
const ADMIN_ROLES: readonly Role[] = ["SUPER_ADMIN", "ADMIN"];
const EMPLOYEE_ROLES: readonly Role[] = ["EMPLOYEE"];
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
const TIMESHEET_VIEW_ROLES: readonly Role[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "EMPLOYEE",
];
const ALL_ROLES: readonly Role[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "EMPLOYEE",
  "VIEWER",
];
const INVOICE_VIEW_ROLES: readonly Role[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "VIEWER",
];
const REQUEST_VIEW_ROLES: readonly Role[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "EMPLOYEE",
];
const SELF_SERVICE_ROLES: readonly Role[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "EMPLOYEE",
];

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

export async function getSettingsView(
  prisma: TargetPrismaClient,
  actor: Actor,
  requestId: string,
) {
  void requestId;
  const [me, organization, preference] = await Promise.all([
    getMe(prisma, actor),
    getOrganization(prisma, actor),
    prisma.user_preference.findUnique({ where: { user_id: actor.id } }),
  ]);
  const rawPrefs = preference?.notification_prefs;
  const notificationPrefs =
    rawPrefs !== null &&
    typeof rawPrefs === "object" &&
    !Array.isArray(rawPrefs)
      ? (rawPrefs as Record<string, unknown>)
      : {};
  return {
    me,
    organization,
    preferences: {
      locale: preference?.locale ?? "en",
      notificationPrefs,
    },
  };
}

export async function listPeopleView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  requireRoles(actor, PEOPLE_VIEW_ROLES);
  const query = parseInput(listPeopleQuerySchema, rawQuery);
  return listPeople(prisma, actor, query, { requestId });
}

export async function getPersonView(
  prisma: TargetPrismaClient,
  actor: Actor,
  id: string,
  requestId: string,
) {
  requireRoles(actor, PEOPLE_VIEW_ROLES);
  const params = parseInput(personIdParamsSchema, { id });
  return getPerson(prisma, actor, params.id, { requestId });
}

export async function listClientsView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, CLIENT_VIEW_ROLES);
  const query = parseInput(listSetupQuerySchema, rawQuery);
  return listClients(prisma, actor, query);
}

export async function listProjectsView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, PROJECT_VIEW_ROLES);
  const query = parseInput(listSetupQuerySchema, rawQuery);
  return listProjects(prisma, actor, query);
}

export async function listJobRolesView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, JOB_ROLE_VIEW_ROLES);
  const query = parseInput(listSetupQuerySchema, rawQuery);
  return listJobRoles(prisma, actor, query);
}

export async function listPlacementsView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, PLACEMENT_VIEW_ROLES);
  const query = parseInput(placementListQuerySchema, rawQuery);
  return listPlacements(prisma, actor, query);
}

export async function getRosterView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, ATTENDANCE_MARK_ROLES);
  const query = parseInput(rosterQuerySchema, rawQuery);
  return getRoster(prisma, actor, query);
}

export async function getAttendanceDayView(
  prisma: TargetPrismaClient,
  actor: Actor,
  id: string,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, ATTENDANCE_MARK_ROLES);
  const params = parseInput(dayIdParamsSchema, { id });
  const row = await prisma.attendance_day.findFirst({
    where: { id: params.id, org_id: actor.orgId },
    include: {
      placement: { select: { project_id: true, supervisor_id: true } },
    },
  });
  if (!row) {
    throw new DomainError("NOT_FOUND", "Attendance day was not found.");
  }
  if (
    actor.role === "SUPERVISOR" &&
    row.placement.supervisor_id !== actor.id
  ) {
    throw new DomainError(
      "FORBIDDEN",
      "You do not have permission to perform this action.",
    );
  }
  return {
    id: row.id,
    employeeId: row.employee_id,
    placementId: row.placement_id,
    projectId: row.placement.project_id,
    workDate: row.work_date.toISOString().slice(0, 10),
    status: row.status,
    isNightShift: row.is_night_shift,
    version: row.version,
  };
}

export async function getDayHistoryView(
  prisma: TargetPrismaClient,
  actor: Actor,
  id: string,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, ATTENDANCE_MARK_ROLES);
  const params = parseInput(dayIdParamsSchema, { id });
  const query = parseInput(dayHistoryQuerySchema, rawQuery);
  return getDayHistory(prisma, actor, params.id, query);
}

export async function getMyAttendanceView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, EMPLOYEE_ROLES);
  const query = parseInput(myAttendanceQuerySchema, rawQuery);
  return getMyAttendance(prisma, actor, query);
}

export async function getAttendanceReportView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, ATTENDANCE_VIEW_ROLES);
  const query = parseInput(reportQuerySchema, rawQuery);
  return getAttendanceReport(prisma, actor, query);
}

export async function getTimesheetView(
  prisma: TargetPrismaClient,
  actor: Actor,
  id: string,
  requestId: string,
) {
  requireRoles(actor, TIMESHEET_VIEW_ROLES);
  const params = parseInput(timesheetIdParamsSchema, { id });
  return getTimesheet(prisma, actor, params.id, { requestId });
}

export async function getPayrollSummaryView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, ATTENDANCE_VIEW_ROLES);
  const query = parseInput(payrollSummaryQuerySchema, rawQuery);
  return getPayrollSummary(prisma, actor, query);
}

export async function listPayRunsView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, ADMIN_ROLES);
  const query = parseInput(payRunsQuerySchema, rawQuery);
  return listPayRuns(prisma, actor, query);
}

export async function getPayRunView(
  prisma: TargetPrismaClient,
  actor: Actor,
  id: string,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, ADMIN_ROLES);
  const params = parseInput(payRunParamsSchema, { id });
  return getPayRun(prisma, actor, params.id);
}

export async function listAdjustmentsView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, ADMIN_ROLES);
  const query = parseInput(adjustmentsQuerySchema, rawQuery);
  return listAdjustments(prisma, actor, query);
}

export async function listMyPayslipsView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, EMPLOYEE_ROLES);
  const query = parseInput(myPayslipsQuerySchema, rawQuery);
  return listMyPayslips(prisma, actor, query);
}

export async function getMyPayslipView(
  prisma: TargetPrismaClient,
  actor: Actor,
  id: string,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, EMPLOYEE_ROLES);
  const params = parseInput(payLineParamsSchema, { id });
  return getMyPayslip(prisma, actor, params.id);
}

export async function listAdvancesView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, ADMIN_ROLES);
  const query = parseInput(advanceListQuerySchema, rawQuery);
  return listAdvances(prisma, actor, query);
}

export async function listMyAdvancesView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, EMPLOYEE_ROLES);
  const query = parseInput(advanceListQuerySchema, rawQuery);
  return listMyAdvances(prisma, actor, query);
}

export async function listRecoveriesView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, ADMIN_ROLES);
  const query = parseInput(advanceListQuerySchema, rawQuery);
  return listRecoveries(prisma, actor, query);
}

export async function getSettlementView(
  prisma: TargetPrismaClient,
  actor: Actor,
  id: string,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, ADMIN_ROLES);
  const params = parseInput(settlementIdParamsSchema, { id });
  return getSettlement(prisma, actor, params.id);
}

export async function listInvoicesView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, INVOICE_VIEW_ROLES);
  const query = parseInput(invoicesQuerySchema, rawQuery);
  return listInvoices(prisma, actor, query);
}

export async function previewInvoiceView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, ADMIN_ROLES);
  const query = parseInput(invoicePreviewQuerySchema, rawQuery);
  return previewInvoice(prisma, actor, query);
}

export async function getInvoiceView(
  prisma: TargetPrismaClient,
  actor: Actor,
  id: string,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, INVOICE_VIEW_ROLES);
  const params = parseInput(invoiceIdParamsSchema, { id });
  return getInvoice(prisma, actor, params.id);
}

export async function listPaymentsView(
  prisma: TargetPrismaClient,
  actor: Actor,
  invoiceId: string,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, INVOICE_VIEW_ROLES);
  const params = parseInput(invoiceIdParamsSchema, { id: invoiceId });
  const query = parseInput(paymentsQuerySchema, rawQuery);
  return listPayments(prisma, actor, params.id, query);
}

export async function listRequestsView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  requireRoles(actor, REQUEST_VIEW_ROLES);
  const query = parseInput(requestListQuerySchema, rawQuery);
  return listRequests(prisma, actor, query, { requestId });
}

export async function getRequestView(
  prisma: TargetPrismaClient,
  actor: Actor,
  id: string,
  requestId: string,
) {
  requireRoles(actor, REQUEST_VIEW_ROLES);
  const params = parseInput(requestIdParamsSchema, { id });
  return getRequest(prisma, prisma, actor, params.id, { requestId });
}

export async function listLeaveTypesView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, ALL_ROLES);
  const query = parseInput(leaveTypesQuerySchema, rawQuery);
  return listLeaveTypes(prisma, actor, query);
}

export async function getLeaveBalancesView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, EMPLOYEE_ROLES);
  const query = parseInput(leaveBalancesQuerySchema, rawQuery);
  return getLeaveBalances(prisma, actor, query);
}

export async function getPolicyView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, ADMIN_ROLES);
  const query = parseInput(getPolicyQuerySchema, rawQuery);
  return getPolicy(prisma, actor, query);
}

export async function listAuditLogView(
  prisma: TargetPrismaClient,
  actor: Actor,
  rawQuery: unknown,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, ADMIN_ROLES);
  const query = parseInput(auditLogQuerySchema, rawQuery);
  return listAuditLog(prisma, actor, query);
}

export async function getMyProfileView(
  prisma: TargetPrismaClient,
  actor: Actor,
  requestId: string,
) {
  void requestId;
  requireRoles(actor, SELF_SERVICE_ROLES);
  return getMe(prisma, actor);
}
