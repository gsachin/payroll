import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

type AdvanceRequest = {
  clientId?: unknown;
  projectId?: unknown;
  employeeIds?: unknown;
  date?: unknown;
  amount?: unknown;
  reason?: unknown;
  notes?: unknown;
};

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export async function GET() {
  try {
    const advances = await prisma.advance.findMany({
      orderBy: { date: "desc" },
      include: {
        client: { select: { id: true, name: true } },
        project: { select: { id: true, name: true } },
        employee: { select: { id: true, name: true, employeeCode: true, mobileNumber: true } },
      },
    });
    return NextResponse.json(advances);
  } catch (error) {
    console.error("Failed to fetch advances:", error);
    return NextResponse.json({ error: "Failed to fetch advances" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as AdvanceRequest;
    const employeeIds = Array.isArray(body.employeeIds)
      ? [...new Set(body.employeeIds.filter(isNonEmptyString))]
      : [];
    const amount = typeof body.amount === "number" ? body.amount : Number(body.amount);

    if (!isNonEmptyString(body.clientId) || !isNonEmptyString(body.projectId) || employeeIds.length === 0 || !isNonEmptyString(body.date) || !Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: "Client, project, at least one employee, date, and a positive amount are required." }, { status: 400 });
    }

    const date = new Date(`${body.date}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime())) return NextResponse.json({ error: "Invalid advance date." }, { status: 400 });

    const [client, project, employees] = await Promise.all([
      prisma.client.findUnique({ where: { id: body.clientId } }),
      prisma.project.findUnique({ where: { id: body.projectId } }),
      prisma.user.findMany({ where: { id: { in: employeeIds }, role: { in: ["EMPLOYEE", "ADMIN"] } }, select: { id: true } }),
    ]);
    if (!client || !project || employees.length !== employeeIds.length || project.clientId !== client.id) return NextResponse.json({ error: "Selected client, project, and employees could not be verified." }, { status: 400 });

    const created = await prisma.$transaction(employeeIds.map((employeeId) => prisma.advance.create({
      data: { clientId: client.id, projectId: project.id, employeeId, date, amount, reason: isNonEmptyString(body.reason) ? body.reason.trim() : null, notes: isNonEmptyString(body.notes) ? body.notes.trim() : null },
      include: { client: { select: { id: true, name: true } }, project: { select: { id: true, name: true } }, employee: { select: { id: true, name: true, employeeCode: true, mobileNumber: true } } },
    })));
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("Failed to create advances:", error);
    const detail = error instanceof Error ? error.message : "Unknown database error";
    return NextResponse.json(
      { error: process.env.NODE_ENV === "production" ? "Failed to create advances" : detail },
      { status: 500 },
    );
  }
}
