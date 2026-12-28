import {  AttendanceStatus, Prisma, Role  } from "@/generated/prisma/client";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  if (session.user.role !== Role.SUPER_ADMIN && session.user.role !== Role.ADMIN) {
    return NextResponse.json({ error: "You are not allowed to mark payroll payments." }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      employeeId?: unknown;
      month?: unknown;
    };
    const { employeeId, month } = body;

    if (typeof employeeId !== "string" || !employeeId.trim()) {
      return NextResponse.json({ error: "Employee is required." }, { status: 400 });
    }
    if (typeof month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return NextResponse.json({ error: "A valid payroll month is required." }, { status: 400 });
    }
    const [year, monthNumber] = month.split("-").map(Number);
    const monthStart = new Date(Date.UTC(year, monthNumber - 1, 1));
    const monthEnd = new Date(Date.UTC(year, monthNumber, 1));
    const now = new Date();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const lastDayOfMonth = new Date(monthEnd.getTime() - 24 * 60 * 60 * 1000);
    const throughDate = today < monthEnd ? today : lastDayOfMonth;
    if (throughDate < monthStart) {
      return NextResponse.json({ error: "The selected payroll month has not started yet." }, { status: 400 });
    }

    const employee = await prisma.user.findUnique({
      where: { id: employeeId },
      select: { id: true, role: true, organizationId: true },
    });
    if (!employee || (employee.role !== Role.EMPLOYEE && employee.role !== Role.ADMIN)) {
      return NextResponse.json({ error: "Employee not found." }, { status: 404 });
    }
    if (
      session.user.role === Role.ADMIN &&
      (!session.user.organizationId || employee.organizationId !== session.user.organizationId)
    ) {
      return NextResponse.json({ error: "You cannot mark payment for this employee." }, { status: 403 });
    }

    const rangeStart = monthStart;
    const rangeEnd = new Date(throughDate);
    rangeEnd.setUTCDate(rangeEnd.getUTCDate() + 1);

    const rangeStartTime = rangeStart.getTime();
    const rangeEndTime = rangeEnd.getTime();
    const attendance = await prisma.$queryRaw<Array<{ paymentStatus: string | null }>>(
      Prisma.sql`
        SELECT "paymentStatus"
        FROM "Attendance"
        WHERE "employeeId" = ${employeeId}
          AND "status" = ${AttendanceStatus.PRESENT}
          AND "date" >= ${rangeStartTime}
          AND "date" < ${rangeEndTime}
      `,
    );

    if (attendance.length === 0) {
      return NextResponse.json({
        error: "No present attendance records exist in the selected period.",
      }, { status: 404 });
    }

    const markedCount = await prisma.$executeRaw(Prisma.sql`
      UPDATE "Attendance"
      SET "paymentStatus" = ${"PAID"}, "updatedAt" = CURRENT_TIMESTAMP
      WHERE "employeeId" = ${employeeId}
        AND "status" = ${AttendanceStatus.PRESENT}
        AND "paymentStatus" IS NULL
        AND "date" >= ${rangeStartTime}
        AND "date" < ${rangeEndTime}
    `);

    const alreadyPaidCount = attendance.length - markedCount;
    if (markedCount === 0) {
      return NextResponse.json({
        error: "All present attendance dates in this period are already paid.",
        alreadyPaidCount,
      }, { status: 409 });
    }

    return NextResponse.json({
      success: true,
      fromDate: rangeStart.toISOString().slice(0, 10),
      throughDate: throughDate.toISOString().slice(0, 10),
      markedCount,
      alreadyPaidCount,
    });
  } catch (error) {
    console.error("Failed to mark payroll payment:", error);
    return NextResponse.json({ error: "Unable to mark payroll payment." }, { status: 500 });
  }
}