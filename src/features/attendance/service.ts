import type { Prisma } from "@/generated/prisma/client";
import { AttendanceStatus, Role } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import {
  AttendanceListItem,
  AttendanceQueryInput,
  BulkAttendanceInput,
  EditAttendanceInput,
  MarkAttendanceInput,
} from "@/features/attendance/schemas";

function normalizeDate(date: Date) {
  const normalized = new Date(date);
  normalized.setUTCHours(0, 0, 0, 0);
  return normalized;
}

function toListItem(attendance: {
  id: string;
  employeeId: string;
  employee: { id: string; name: string; organization?: { name: string } | null };
  organizationId: string | null;
  organization: { id: string; name: string } | null;
  date: Date;
  status: AttendanceStatus;
  notes: string | null;
  grade: string | null;
  billRate: number | null;
  costRate: number | null;
  nightShiftAllowance: number | null;
  otherAllowance: number | null;
  expenses: number | null;
  expensesRecoverable: number | null;
  advancesOutstanding: number | null;
  markedBy: { id: string; name: string };
  createdAt: Date;
  updatedAt: Date;
}): AttendanceListItem {
  return {
    id: attendance.id,
    employeeId: attendance.employeeId,
    employeeName: attendance.employee.name,
    organizationId: attendance.organizationId ?? "",
    organizationName: attendance.organization?.name ?? attendance.employee.organization?.name ?? "",
    date: attendance.date.toISOString(),
    status: attendance.status,
    notes: attendance.notes ?? undefined,
    grade: attendance.grade,
    billRate: attendance.billRate,
    costRate: attendance.costRate,
    nightShiftAllowance: attendance.nightShiftAllowance,
    otherAllowance: attendance.otherAllowance,
    expenses: attendance.expenses,
    expensesRecoverable: attendance.expensesRecoverable,
    advancesOutstanding: attendance.advancesOutstanding,
    markedById: attendance.markedBy.id,
    markedByName: attendance.markedBy.name,
    createdAt: attendance.createdAt.toISOString(),
    updatedAt: attendance.updatedAt.toISOString(),
  };
}

export async function listEmployees(actor: { role: Role; organizationId?: string | null }) {
  const where: Prisma.UserWhereInput = { role: "EMPLOYEE" };
  if (actor.role === "ADMIN") {
    where.organizationId = actor.organizationId;
  }

  return prisma.user.findMany({
    where,
    select: {
      id: true,
      name: true,
      organizationId: true,
      organization: { select: { id: true, name: true } },
      projectAssignmentEmployees: {
        take: 1,
        orderBy: { createdAt: "desc" },
        select: {
          assignment: {
            select: {
              client: { select: { id: true, name: true } },
              project: { select: { id: true, name: true } },
              jobRole: { select: { name: true } },
            },
          },
        },
      },
    },
    orderBy: { name: "asc" },
  });
}

export async function listAttendance(input: AttendanceQueryInput, actor: { id: string; role: Role; organizationId?: string | null }) {
  const where: Prisma.AttendanceWhereInput = {};

  if (input.employeeId) {
    where.employeeId = input.employeeId;
  }

  if (input.status) {
    where.status = input.status;
  }

  if (input.startDate || input.endDate) {
    const dateFilter: Prisma.DateTimeFilter = {};
    if (input.startDate) {
      dateFilter.gte = normalizeDate(new Date(input.startDate));
    }
    if (input.endDate) {
      const endDate = normalizeDate(new Date(input.endDate));
      endDate.setUTCHours(23, 59, 59, 999);
      dateFilter.lte = endDate;
    }
    where.date = dateFilter;
  }

  if (actor.role === "EMPLOYEE") {
    where.employeeId = actor.id;
  } else if (actor.role === "ADMIN") {
    where.organizationId = actor.organizationId;
  }

  const attendance = await prisma.attendance.findMany({
    where,
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    include: {
      employee: { select: { id: true, name: true, organizationId: true, organization: { select: { name: true } } } },
      markedBy: { select: { id: true, name: true } },
      organization: { select: { id: true, name: true } },
    },
  });

  return attendance.map(toListItem);
}

export async function listDailyAttendance(
  date: string,
  actor: { role: Role; organizationId?: string | null },
  options?: { search?: string; organizationId?: string | null },
) {
  const normalizedDate = normalizeDate(new Date(date));
  const endDate = new Date(normalizedDate);
  endDate.setUTCHours(23, 59, 59, 999);

  const employeeWhere: Prisma.UserWhereInput = { role: "EMPLOYEE" };
  if (actor.role === "ADMIN") {
    employeeWhere.organizationId = actor.organizationId;
  }

  if (options?.organizationId) {
    employeeWhere.organizationId = options.organizationId;
  }

  if (options?.search) {
    const query = options.search.trim();
    employeeWhere.OR = [
      { name: { contains: query } },
      { email: { contains: query } },
    ];
  }

  const employees = await prisma.user.findMany({
    where: employeeWhere,
    select: {
      id: true,
      name: true,
      organizationId: true,
      organization: { select: { id: true, name: true } },
      projectAssignmentEmployees: {
        where: { assignment: { status: "ACTIVE" } },
        orderBy: { createdAt: "desc" },
        select: {
          assignment: {
            select: {
              client: { select: { id: true, name: true } },
              project: { select: { id: true, name: true } },
              jobRole: { select: { name: true } },
            },
          },
        },
      },
    },
    orderBy: { name: "asc" },
  });

  const employeeIds = employees.map((employee) => employee.id);
  const attendanceRecords = await prisma.attendance.findMany({
    where: {
      employeeId: { in: employeeIds },
      date: { gte: normalizedDate, lte: endDate },
    },
    select: {
      employeeId: true,
      status: true,
      notes: true,
    },
  });

  const attendanceByEmployee = new Map(attendanceRecords.map((record) => [record.employeeId, record]));

  return employees.map((employee) => {
    const attendance = attendanceByEmployee.get(employee.id);
    const assignments = employee.projectAssignmentEmployees.map(
      ({ assignment }) => ({
        clientId: assignment.client.id,
        clientName: assignment.client.name,
        projectId: assignment.project.id,
        projectName: assignment.project.name,
        roleName: assignment.jobRole?.name ?? null,
      }),
    );
    const assignment = assignments[0];
    return {
      employeeId: employee.id,
      employeeName: employee.name,
      organizationId: employee.organizationId,
      organizationName: employee.organization?.name ?? "",
      assignments,
      clientId: assignment?.clientId ?? null,
      clientName: assignment?.clientName ?? null,
      projectId: assignment?.projectId ?? null,
      projectName: assignment?.projectName ?? null,
      roleName: assignment?.roleName ?? null,
      // This is the Attendance.status record for the requested date; undefined means no record exists.
      status: attendance ? attendance.status : undefined,
      notes: attendance?.notes ?? undefined,
    };
  });
}

export async function markAttendance(input: MarkAttendanceInput, actor: { id: string; role: Role; organizationId?: string | null }) {
  if (actor.role !== "SUPER_ADMIN" && actor.role !== "ADMIN") {
    throw new Error("Only admins can mark attendance.");
  }

  const employee = await prisma.user.findUnique({
    where: { id: input.employeeId },
    include: {
      organization: true,
      projectAssignmentEmployees: {
        where: { assignment: { status: "ACTIVE" } },
        take: 1,
        orderBy: { createdAt: "desc" },
        include: { assignment: { include: { jobRole: true } } },
      },
    },
  });

  if (!employee || employee.role !== "EMPLOYEE") {
    throw new Error("Selected user is not an employee.");
  }

  if (actor.role === "ADMIN" && employee.organizationId !== actor.organizationId) {
    throw new Error("You can only mark attendance for employees in your organization.");
  }

  const date = normalizeDate(new Date(input.date));
  const jobRole = employee.projectAssignmentEmployees[0]?.assignment.jobRole;
  const attendance = await prisma.attendance.upsert({
    where: { employeeId_date: { employeeId: input.employeeId, date } },
    update: {
      status: input.status,
      notes: input.notes,
      markedById: actor.id,
      grade: jobRole?.grade ?? null,
      billRate: jobRole?.billRate ?? null,
      costRate: jobRole?.costRate ?? null,
      nightShiftAllowance: jobRole?.nightShiftAllowance ?? null,
      otherAllowance: jobRole?.otherAllowance ?? null,
      expenses: jobRole?.expenses ?? 0,
      expensesRecoverable: jobRole?.expensesRecoverable ?? 0,
      advancesOutstanding: jobRole?.advancesOutstanding ?? 0,
    },
    create: {
      employeeId: input.employeeId,
      markedById: actor.id,
      organizationId: employee.organizationId ?? actor.organizationId!,
      date,
      status: input.status,
      notes: input.notes,
      grade: jobRole?.grade ?? null,
      billRate: jobRole?.billRate ?? null,
      costRate: jobRole?.costRate ?? null,
      nightShiftAllowance: jobRole?.nightShiftAllowance ?? null,
      otherAllowance: jobRole?.otherAllowance ?? null,
      expenses: jobRole?.expenses ?? 0,
      expensesRecoverable: jobRole?.expensesRecoverable ?? 0,
      advancesOutstanding: jobRole?.advancesOutstanding ?? 0,
    },
    include: {
      employee: { select: { id: true, name: true } },
      markedBy: { select: { id: true, name: true } },
      organization: { select: { id: true, name: true } },
    },
  });

  return toListItem(attendance);
}

export async function bulkMarkAttendance(input: BulkAttendanceInput, actor: { id: string; role: Role; organizationId?: string | null }) {
  if (actor.role !== "SUPER_ADMIN" && actor.role !== "ADMIN") {
    throw new Error("Only admins can bulk mark attendance.");
  }

  const employeeIds = Array.from(new Set(input.entries.map((item) => item.employeeId)));
  const employees = await prisma.user.findMany({
    where: { id: { in: employeeIds } },
    select: {
      id: true,
      role: true,
      organizationId: true,
      name: true,
      projectAssignmentEmployees: {
        where: { assignment: { status: "ACTIVE" } },
        take: 1,
        orderBy: { createdAt: "desc" },
        select: { assignment: { select: { jobRole: true } } },
      },
    },
  });

  const employeeMap = new Map(employees.map((employee) => [employee.id, employee]));

  const results = [];
  for (const entry of input.entries) {
    const employee = employeeMap.get(entry.employeeId);
    if (!employee || employee.role !== "EMPLOYEE") {
      continue;
    }

    if (actor.role === "ADMIN" && employee.organizationId !== actor.organizationId) {
      continue;
    }

    const date = normalizeDate(new Date(entry.date));
    const jobRole = employee.projectAssignmentEmployees[0]?.assignment.jobRole;
    const attendance = await prisma.attendance.upsert({
      where: { employeeId_date: { employeeId: entry.employeeId, date } },
      update: {
        status: entry.status,
        notes: entry.notes,
        markedById: actor.id,
        grade: jobRole?.grade ?? null,
        billRate: jobRole?.billRate ?? null,
        costRate: jobRole?.costRate ?? null,
        nightShiftAllowance: jobRole?.nightShiftAllowance ?? null,
        otherAllowance: jobRole?.otherAllowance ?? null,
        expenses: jobRole?.expenses ?? 0,
        expensesRecoverable: jobRole?.expensesRecoverable ?? 0,
        advancesOutstanding: jobRole?.advancesOutstanding ?? 0,
      },
      create: {
        employeeId: entry.employeeId,
        markedById: actor.id,
        organizationId: employee.organizationId ?? actor.organizationId!,
        date,
        status: entry.status,
        notes: entry.notes,
        grade: jobRole?.grade ?? null,
        billRate: jobRole?.billRate ?? null,
        costRate: jobRole?.costRate ?? null,
        nightShiftAllowance: jobRole?.nightShiftAllowance ?? null,
        otherAllowance: jobRole?.otherAllowance ?? null,
        expenses: jobRole?.expenses ?? 0,
        expensesRecoverable: jobRole?.expensesRecoverable ?? 0,
        advancesOutstanding: jobRole?.advancesOutstanding ?? 0,
      },
      include: {
        employee: { select: { id: true, name: true } },
        markedBy: { select: { id: true, name: true } },
        organization: { select: { id: true, name: true } },
      },
    });
    results.push(toListItem(attendance));
  }

  return results;
}

export async function editAttendance(input: EditAttendanceInput, actor: { id: string; role: Role; organizationId?: string | null }) {
  const attendance = await prisma.attendance.findUnique({
    where: { id: input.id },
    include: {
      employee: {
        include: {
          projectAssignmentEmployees: {
            where: { assignment: { status: "ACTIVE" } },
            take: 1,
            orderBy: { createdAt: "desc" },
            include: { assignment: { include: { jobRole: true } } },
          },
        },
      },
      organization: true,
    },
  });

  if (!attendance) {
    throw new Error("Attendance record not found.");
  }

  if (actor.role === "ADMIN" && attendance.organizationId !== actor.organizationId) {
    throw new Error("You can only edit attendance within your organization.");
  }

  if (actor.role === "EMPLOYEE" && attendance.employeeId !== actor.id) {
    throw new Error("Employees can only view their own attendance.");
  }

  if (actor.role !== "SUPER_ADMIN" && actor.role !== "ADMIN") {
    throw new Error("You do not have permission to edit attendance.");
  }

  const jobRole = attendance.employee.projectAssignmentEmployees[0]?.assignment.jobRole;
  const updated = await prisma.attendance.update({
    where: { id: input.id },
    data: {
      status: input.status,
      notes: input.notes,
      markedById: actor.id,
      grade: jobRole?.grade ?? null,
      billRate: jobRole?.billRate ?? null,
      costRate: jobRole?.costRate ?? null,
      nightShiftAllowance: jobRole?.nightShiftAllowance ?? null,
      otherAllowance: jobRole?.otherAllowance ?? null,
      expenses: jobRole?.expenses ?? 0,
      expensesRecoverable: jobRole?.expensesRecoverable ?? 0,
      advancesOutstanding: jobRole?.advancesOutstanding ?? 0,
    },
    include: {
      employee: { select: { id: true, name: true } },
      markedBy: { select: { id: true, name: true } },
      organization: { select: { id: true, name: true } },
    },
  });

  return toListItem(updated);
}

export async function getAttendanceReport(actor: { id: string; role: Role; organizationId?: string | null }, month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const start = new Date(year, monthNumber - 1, 1);
  const end = new Date(year, monthNumber, 0, 23, 59, 59, 999);

  const where: Prisma.AttendanceWhereInput = { date: { gte: start, lte: end } };
  if (actor.role === "ADMIN") {
    where.organizationId = actor.organizationId;
  } else if (actor.role === "EMPLOYEE") {
    where.employeeId = actor.id;
  }

  const attendance = await prisma.attendance.findMany({
    where,
    include: {
      employee: { select: { id: true, name: true } },
    },
  });

  const byEmployee = new Map<string, { name: string; totals: Partial<Record<AttendanceStatus, number>>; total: number }>();
  for (const record of attendance) {
    const employeeName = record.employee.name;
    const totals = byEmployee.get(record.employeeId) ?? {
      name: employeeName,
      totals: {},
      total: 0,
    };
    totals.totals[record.status] = (totals.totals[record.status] ?? 0) + 1;
    totals.total += 1;
    byEmployee.set(record.employeeId, totals);
  }

  return Array.from(byEmployee.entries()).map(([employeeId, row]) => ({
    employeeId,
    employeeName: row.name,
    totals: row.totals,
    totalDays: row.total,
  }));
}
