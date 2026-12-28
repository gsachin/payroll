import {  EmploymentStatus, Role  } from "@/generated/prisma/enums";
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type RouteProps = { params: Promise<{ id: string }> };

const exitReasons = new Set([
  "RESIGNATION",
  "RETIREMENT",
  "TERMINATION",
  "CONTRACT_END",
  "OTHER",
]);

function parseDate(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value
    ? null
    : date;
}

export async function POST(request: Request, { params }: RouteProps) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (session.user.role !== Role.SUPER_ADMIN && session.user.role !== Role.ADMIN) {
    return NextResponse.json({ error: "You are not allowed to record employee exits." }, { status: 403 });
  }

  const { id: employeeId } = await params;
  try {
    const body = (await request.json()) as {
      lastWorkingDate?: unknown;
      reason?: unknown;
      notes?: unknown;
    };
    const lastWorkingDate = parseDate(body.lastWorkingDate);
    if (!lastWorkingDate) {
      return NextResponse.json({ error: "Enter a valid last working date." }, { status: 400 });
    }
    if (typeof body.reason !== "string" || !exitReasons.has(body.reason)) {
      return NextResponse.json({ error: "Select a valid exit reason." }, { status: 400 });
    }
    if (body.notes !== undefined && (typeof body.notes !== "string" || body.notes.length > 500)) {
      return NextResponse.json({ error: "Exit notes must be 500 characters or fewer." }, { status: 400 });
    }

    const employee = await prisma.user.findUnique({
      where: { id: employeeId },
      select: { id: true, role: true, organizationId: true, employmentStatus: true },
    });
    if (!employee || (employee.role !== Role.EMPLOYEE && employee.role !== Role.ADMIN)) {
      return NextResponse.json({ error: "Employee not found." }, { status: 404 });
    }
    if (
      session.user.role === Role.ADMIN &&
      (!session.user.organizationId || employee.organizationId !== session.user.organizationId)
    ) {
      return NextResponse.json({ error: "You cannot record an exit for this employee." }, { status: 403 });
    }
    if (employee.employmentStatus === EmploymentStatus.INACTIVE) {
      return NextResponse.json({ error: "This employee is already inactive." }, { status: 409 });
    }

    const now = new Date();
    await prisma.$transaction(async (transaction) => {
      await transaction.$executeRaw`
        UPDATE "User"
        SET "employmentStatus" = ${EmploymentStatus.INACTIVE},
            "status" = ${EmploymentStatus.INACTIVE},
            "lastWorkingDate" = ${lastWorkingDate.getTime()},
            "exitReason" = ${body.reason as string},
            "exitNotes" = ${typeof body.notes === "string" ? body.notes.trim() || null : null},
            "updatedAt" = ${now.getTime()}
        WHERE "id" = ${employeeId}
      `;
      await transaction.projectAssignmentEmployee.deleteMany({ where: { employeeId } });
      await transaction.employeeAuditLog.create({
        data: {
          action: "UPDATED",
          employeeId,
          actorId: session.user.id,
          organizationId: employee.organizationId,
          details: `Employee exit recorded. Last working date: ${lastWorkingDate.toISOString().slice(0, 10)}. Reason: ${body.reason}.`,
        },
      });
    });

    revalidatePath("/dashboard/super-admin/employees");
    revalidatePath("/dashboard/assignments");
    revalidatePath("/dashboard/projects");
    return NextResponse.json({
      success: true,
      employeeId,
      employmentStatus: EmploymentStatus.INACTIVE,
      lastWorkingDate: lastWorkingDate.toISOString(),
    });
  } catch (error) {
    console.error("Failed to record employee exit:", error);
    return NextResponse.json({ error: "Unable to record employee exit." }, { status: 500 });
  }
}