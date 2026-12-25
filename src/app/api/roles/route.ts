import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const roles = await prisma.jobRole.findMany({ orderBy: { createdAt: "desc" } });
  return NextResponse.json(roles);
}

export async function POST(request: Request) {
  const body = await request.json();
  const created = await prisma.jobRole.create({ data: body });
  return NextResponse.json(created, { status: 201 });
}
