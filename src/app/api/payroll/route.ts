import { NextResponse } from "next/server";
import {  Prisma  } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

function getMonthRange(month: string | null) {
  const [year, monthNumber] = (month ?? "2026-05").split("-").map(Number);
  const safeYear = Number.isInteger(year) ? year : 2026;
  const safeMonth = Number.isInteger(monthNumber) && monthNumber >= 1 && monthNumber <= 12 ? monthNumber : 5;
  return {
    start: new Date(Date.UTC(safeYear, safeMonth - 1, 1)),
    end: new Date(Date.UTC(safeYear, safeMonth, 1)),
  };
}

function formatAmount(value: number) {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Math.round(value));
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const { start, end } = getMonthRange(searchParams.get("month"));

    const employees = await prisma.user.findMany({
      where: { role: { in: ["EMPLOYEE", "ADMIN"] } },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        employeeCode: true,
        mobileNumber: true,
        projectAssignmentEmployees: {
          where: { assignment: { status: "ACTIVE" } },
          select: {
            assignment: {
              select: {
                project: { select: { id: true, name: true } },
                client: { select: { id: true, name: true } },
                jobRole: { select: { name: true, costRate: true } },
              },
            },
          },
        },
        attendance: {
          where: { date: { gte: start, lt: end } },
          select: { status: true, costRate: true },
        },
      },
    });

    const paidAttendance = await prisma.$queryRaw<
      Array<{ employeeId: string; count: bigint }>
    >(Prisma.sql`
      SELECT "employeeId", COUNT(*) AS "count"
      FROM "Attendance"
      WHERE "status" = ${"PRESENT"}
        AND "paymentStatus" = ${"PAID"}
        AND "date" >= ${start.getTime()}
        AND "date" < ${end.getTime()}
      GROUP BY "employeeId"
    `);
    const paidPresentByEmployee = new Map(
      paidAttendance.map((record) => [record.employeeId, Number(record.count)]),
    );

    const rows = employees.flatMap((employee) => {
      const present = employee.attendance.filter((item) => item.status === "PRESENT").length;
      const paidPresent = paidPresentByEmployee.get(employee.id) ?? 0;
      const halfDay = employee.attendance.filter((item) => item.status === "HALF_DAY").length;
      const absent = employee.attendance.filter((item) => item.status !== "PRESENT" && item.status !== "HALF_DAY").length;
      const assignments = employee.projectAssignmentEmployees.length > 0 ? employee.projectAssignmentEmployees : [null];

      return assignments.map((assignment) => {
        const project = assignment?.assignment.project;
        const client = assignment?.assignment.client;
        const assignedCostRate = assignment?.assignment.jobRole?.costRate ?? 0;
        const rate = employee.attendance.find((item) => item.costRate !== null)?.costRate ?? assignedCostRate;
        const gross = employee.attendance.reduce((total, attendance) => {
          const attendanceRate = attendance.costRate ?? assignedCostRate;
          if (attendance.status === "PRESENT") return total + attendanceRate;
          if (attendance.status === "HALF_DAY") return total + attendanceRate * 0.5;
          return total;
        }, 0);
        return {
          id: `${employee.id}-${project?.id ?? "unassigned"}`,
          employeeId: employee.id,
          initials: employee.name.split(" ").map((part) => part[0]).filter(Boolean).slice(0, 2).join("").toUpperCase(),
          name: employee.name,
          phone: employee.employeeCode ?? employee.mobileNumber ?? "-",
          clientId: client?.id ?? "",
          projectId: project?.id ?? "",
          project: client?.name ?? "Unassigned",
          projectName: project?.name ?? "No project assigned",
          role: assignment?.assignment.jobRole?.name ?? "-",
          rate: formatAmount(rate),
          worked: `${present} / ${halfDay} / ${absent}`,
          presentDays: present,
          paidPresentDays: paidPresent,
          gross: formatAmount(gross),
          advances: "₹0",
          advanceDeduction: "(₹0)",
          expenses: "₹0",
          expenseDeduction: "(₹0)",
          net: formatAmount(gross),
          status: present > 0 && paidPresent === present ? "Paid" as const : "Pending" as const,
          color: "bg-slate-100 text-slate-700",
        };
      });
    });

    return NextResponse.json({ rows });
  } catch (error) {
    console.error("Failed to fetch payroll:", error);
    return NextResponse.json({ error: "Failed to fetch payroll" }, { status: 500 });
  }
}