import { NextResponse } from "next/server";
import { listUsersPage } from "@/features/users/service";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const cursor = searchParams.get("cursor");
  const rawLimit = Number(searchParams.get("limit") ?? "100");
  const limit = Number.isFinite(rawLimit)
    ? Math.min(Math.max(Math.trunc(rawLimit), 25), 250)
    : 100;

  const result = await listUsersPage({ cursor: cursor || undefined, limit });

  return NextResponse.json(result);
}
