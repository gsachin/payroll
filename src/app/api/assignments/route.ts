import { NextResponse } from "next/server";
import { getAssignments } from "@/features/assignments/service";

export async function GET() {
  try {
    const assignments = await getAssignments();
    return NextResponse.json(assignments);
  } catch (error) {
    console.error("Failed to fetch assignments:", error);
    return NextResponse.json({ error: "Failed to fetch assignments" }, { status: 500 });
  }
}
