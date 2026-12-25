import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function getMonthRange(month: string | null) {
  if (!month) return undefined;

  const [year, monthNumber] = month.split("-").map(Number);
  const safeYear = Number.isInteger(year) ? year : 2026;
  const safeMonth = Number.isInteger(monthNumber) && monthNumber >= 1 && monthNumber <= 12 ? monthNumber : 1;

  return {
    start: new Date(Date.UTC(safeYear, safeMonth - 1, 1, 0, 0, 0, 0)),
    end: new Date(Date.UTC(safeYear, safeMonth, 0, 23, 59, 59, 999)),
  };
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const month = searchParams.get("month");
    const clientId = searchParams.get("clientId") || undefined;
    const projectId = searchParams.get("projectId") || undefined;
    const range = getMonthRange(month);

    const employees = await prisma.user.findMany({
      where: { role: "EMPLOYEE" },
      select: {
        id: true,
        name: true,
        projectAssignmentEmployees: {
          where: {
            assignment: {
              status: "ACTIVE",
              ...(clientId ? { clientId } : {}),
              ...(projectId ? { projectId } : {}),
            },
          },
          orderBy: { createdAt: "desc" },
          select: {
            assignment: {
              select: {
                clientId: true,
                projectId: true,
                billRateOverride: true,
                jobRole: {
                  select: {
                    billRate: true,
                    nightShiftAllowance: true,
                    otherAllowance: true,
                  },
                },
              },
            },
          },
        },
        attendance: {
          where: range
            ? {
                date: {
                  gte: range.start,
                  lte: range.end,
                },
              }
            : {},
          select: {
            status: true,
            billRate: true,
            nightShiftAllowance: true,
            otherAllowance: true,
          },
        },
      },
    });

    const assignedEmployeeIds = new Set<string>();
    let totalInvoice = 0;
    let fullDays = 0;
    let halfDays = 0;
    const presentDayBillRates: number[] = [];

    for (const employee of employees) {
      const matchesScope = employee.projectAssignmentEmployees.some((row) => {
        const assignment = row.assignment;
        return (!clientId || assignment.clientId === clientId) && (!projectId || assignment.projectId === projectId);
      });

      if (matchesScope) {
        assignedEmployeeIds.add(employee.id);
      }
    }

    for (const employee of employees) {
      if (!assignedEmployeeIds.has(employee.id)) continue;

      const activeAssignments = employee.projectAssignmentEmployees.map((row) => row.assignment);

      for (const record of employee.attendance) {
        const assignment =
          activeAssignments.find(
            (item) => (!clientId || item.clientId === clientId) && (!projectId || item.projectId === projectId),
          ) ?? activeAssignments[0] ?? null;

        if (record.status !== "PRESENT" && record.status !== "HALF_DAY") {
          continue;
        }

        const unitRate = record.billRate ?? assignment?.billRateOverride ?? assignment?.jobRole?.billRate ?? 0;
        const allowance = (record.nightShiftAllowance ?? assignment?.jobRole?.nightShiftAllowance ?? 0) + (record.otherAllowance ?? assignment?.jobRole?.otherAllowance ?? 0);
        const units = record.status === "PRESENT" ? 1 : 0.5;

        if (record.status === "PRESENT") {
          presentDayBillRates.push(unitRate);
        }

        totalInvoice += units * (unitRate + allowance);

        if (record.status === "PRESENT") {
          fullDays += 1;
        }

        if (record.status === "HALF_DAY") {
          halfDays += 1;
        }
      }
    }

    return NextResponse.json({
      totalInvoice,
      totalEmployees: assignedEmployeeIds.size,
      fullDays,
      halfDays,
      billableDays: fullDays + halfDays * 0.5,
      presentDayBillRates,
    });
  } catch (error) {
    console.error("Failed to calculate invoice totals:", error);
    return NextResponse.json({ error: "Failed to calculate invoice totals" }, { status: 500 });
  }
}
