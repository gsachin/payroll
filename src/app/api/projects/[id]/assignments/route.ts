import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

type RouteParams = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: RouteParams) {
  const resolvedParams = await params;
  const { id } = resolvedParams;

  try {
    const body = await request.json();

    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) return NextResponse.json({ ok: false, error: "Project not found" }, { status: 404 });

    const {
      employeeIds = [],
      supervisorId = null,
      startDate = null,
      endDate = null,
      jobRoleId = null,
      allocationPercent = 100,
      billRateOverride = null,
      costRateOverride = null,
      status = null,
    } = body || {};

    if (!Array.isArray(employeeIds) || employeeIds.length === 0) {
      return NextResponse.json({ ok: false, error: "Select at least one active employee." }, { status: 400 });
    }

    const assignment = await prisma.$transaction(async (transaction) => {
      const eligibleEmployees = await transaction.user.findMany({
        where: {
          id: { in: employeeIds },
          role: { in: ["EMPLOYEE", "ADMIN"] },
          employmentStatus: "ACTIVE",
        },
        select: { id: true },
      });
      if (eligibleEmployees.length !== new Set(employeeIds).size) {
        throw new Error("Assignments can only be created for active employees.");
      }

      const createdAssignment = await transaction.projectAssignment.create({
        data: {
          clientId: project.clientId,
          projectId: project.id,
          jobRoleId: jobRoleId ?? null,
          supervisorId: supervisorId ?? null,
          startDate: startDate ? new Date(startDate) : null,
          endDate: endDate ? new Date(endDate) : null,
          billRateOverride: billRateOverride ?? null,
          costRateOverride: costRateOverride ?? null,
          status: status ?? undefined,
          employees: {
            create: employeeIds.map((empId: string) => ({ employeeId: empId, allocationPercent: allocationPercent ?? 100 })),
          },
        },
        include: { employees: true },
      });

      if (Array.isArray(employeeIds) && employeeIds.length > 0) {
        await transaction.user.updateMany({
          where: { id: { in: employeeIds }, role: "EMPLOYEE" },
          data: { status: "ASSIGNED" },
        });
      }

      return createdAssignment;
    });

    return NextResponse.json({ ok: true, assignment });
  } catch (err) {
    if (err instanceof Error && err.message === "Assignments can only be created for active employees.") {
      return NextResponse.json({ ok: false, error: err.message }, { status: 400 });
    }
    console.error("Error saving assignment:", err);
    return NextResponse.json({ ok: false, error: "Internal server error" }, { status: 500 });
  }
}
