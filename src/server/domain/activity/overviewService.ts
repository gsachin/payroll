import type { Actor } from "../../platform/auth";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import {
  requireCapability,
  resolvePolicyVersion,
} from "../identity/capabilities";
import { istMonthBounds, istToday } from "../policy/rules";

type AnyDb = DbClient | TargetPrismaClient;

const PRESENT_STATUSES = new Set(["PRESENT", "HALF_DAY", "WFH"]);

export type OverviewDto = {
  readonly date: string;
  readonly headcount: number;
  readonly presentToday: number;
  readonly unmarkedToday: number;
  readonly activeProjects: number;
  readonly invoicedThisMonthPaise: number;
  readonly waitingRequests: number;
};

export type OverviewResult = {
  readonly data: OverviewDto;
  readonly meta: {
    readonly serverTime: string;
    readonly policyVersion: string;
  };
};

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export async function getOverview(
  db: AnyDb,
  actor: Actor,
  now: Date = new Date(),
): Promise<OverviewResult> {
  requireCapability(actor, "overview.view");

  const today = istToday(now);
  const todayDate = dateOnly(today);
  const month = istMonthBounds(today.slice(0, 7));

  const employees = await db.user_account.findMany({
    where: {
      org_id: actor.orgId,
      role: "EMPLOYEE",
      status: "ACTIVE",
      AND: [
        { OR: [{ joined_on: null }, { joined_on: { lte: todayDate } }] },
        { OR: [{ exited_on: null }, { exited_on: { gte: todayDate } }] },
      ],
    },
    select: { id: true },
  });
  const employeeIds = employees.map((employee) => employee.id);

  const [attendance, activeProjects, invoiceTotal, waitingRequests] =
    await Promise.all([
      employeeIds.length === 0
        ? Promise.resolve([])
        : db.attendance_day.findMany({
            where: {
              org_id: actor.orgId,
              employee_id: { in: employeeIds },
              work_date: todayDate,
            },
            select: { employee_id: true, status: true },
          }),
      db.project.count({
        where: { org_id: actor.orgId, status: "ACTIVE" },
      }),
      db.invoice.aggregate({
        where: {
          org_id: actor.orgId,
          status: { not: "VOID" },
          issued_on: {
            gte: dateOnly(month.startDate),
            lte: dateOnly(month.endDate),
          },
        },
        _sum: { total_paise: true },
      }),
      db.request.count({
        where: { org_id: actor.orgId, status: "WAITING" },
      }),
    ]);

  const markedEmployeeIds = new Set(
    attendance.map((row) => row.employee_id),
  );
  const presentEmployeeIds = new Set(
    attendance
      .filter((row) => PRESENT_STATUSES.has(row.status))
      .map((row) => row.employee_id),
  );
  const headcount = employeeIds.length;
  const policyVersion = await resolvePolicyVersion(db, actor.orgId, now);

  return {
    data: {
      date: today,
      headcount,
      presentToday: presentEmployeeIds.size,
      unmarkedToday: Math.max(0, headcount - markedEmployeeIds.size),
      activeProjects,
      invoicedThisMonthPaise: Number(invoiceTotal._sum.total_paise ?? BigInt(0)),
      waitingRequests,
    },
    meta: {
      serverTime: now.toISOString(),
      policyVersion,
    },
  };
}
