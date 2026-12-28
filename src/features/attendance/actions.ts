"use server";

import { revalidatePath } from "next/cache";
import { ZodError, z } from "zod";
import { requireAuth, requireRole } from "@/lib/auth/guards";
import {  Role  } from "@/generated/prisma/enums";
import {
  attendanceStatusEnum,
  bulkAttendanceSchema,
  editAttendanceSchema,
  markAttendanceSchema,
  attendanceQuerySchema,
  ActionResult,
  AttendanceListItem,
  DailyAttendanceRow,
} from "@/features/attendance/schemas";
import {
  bulkMarkAttendance,
  editAttendance,
  getAttendanceReport,
  listAttendance,
  listDailyAttendance,
  markAttendance,
} from "@/features/attendance/service";

const ATTENDANCE_PATH = "/dashboard/attendance";

function formatZodErrors(error: ZodError): Record<string, string[]> {
  return error.flatten().fieldErrors as Record<string, string[]>;
}

function handleActionError<T>(error: unknown): ActionResult<T> {
  if (error instanceof ZodError) {
    return {
      success: false,
      error: "Please fix the validation errors.",
      fieldErrors: formatZodErrors(error),
    };
  }

  if (error instanceof Error) {
    return { success: false, error: error.message };
  }

  return { success: false, error: "Something went wrong. Please try again." };
}

export async function getAttendanceAction(
  input: unknown,
): Promise<ActionResult<AttendanceListItem[]>> {
  try {
    const session = await requireAuth();
    const parsed = attendanceQuerySchema.parse(input);
    const attendance = await listAttendance(parsed, {
      id: session.user.id,
      role: session.user.role,
      organizationId: session.user.organizationId,
    });
    return { success: true, data: attendance };
  } catch (error) {
    return handleActionError(error);
  }
}

export async function getDailyAttendanceAction(
  input: unknown,
): Promise<ActionResult<DailyAttendanceRow[]>> {
  try {
    const { date, search, organizationId } = z
      .object({
        date: z.string().refine((value) => !Number.isNaN(Date.parse(value)), {
          message: "Enter a valid date.",
        }),
        search: z.string().optional(),
        organizationId: z.string().optional(),
      })
      .parse(input);

    const session = await requireAuth();
    const dailyAttendance = await listDailyAttendance(
      date,
      {
        role: session.user.role,
        organizationId: session.user.organizationId,
      },
      {
        search,
        organizationId,
      },
    );

    return { success: true, data: dailyAttendance };
  } catch (error) {
    return handleActionError(error);
  }
}

export async function markAttendanceAction(
  input: unknown,
): Promise<ActionResult<AttendanceListItem>> {
  try {
    const session = await requireRole(["SUPER_ADMIN", "ADMIN"]);
    const parsed = markAttendanceSchema.parse(input);
    const attendance = await markAttendance(parsed, {
      id: session.user.id,
      role: session.user.role,
      organizationId: session.user.organizationId,
    });
    revalidatePath(ATTENDANCE_PATH);
    return { success: true, data: attendance };
  } catch (error) {
    return handleActionError(error);
  }
}

export async function bulkAttendanceAction(
  input: unknown,
): Promise<ActionResult<AttendanceListItem[]>> {
  try {
    const session = await requireRole(["SUPER_ADMIN", "ADMIN"]);
    const parsed = bulkAttendanceSchema.parse(input);
    const attendance = await bulkMarkAttendance(parsed, {
      id: session.user.id,
      role: session.user.role,
      organizationId: session.user.organizationId,
    });
    revalidatePath(ATTENDANCE_PATH);
    return { success: true, data: attendance };
  } catch (error) {
    return handleActionError(error);
  }
}

export async function saveDailyAttendanceAction(
  input: unknown,
): Promise<ActionResult<AttendanceListItem[]>> {
  try {
    const session = await requireRole(["SUPER_ADMIN", "ADMIN"]);
    const parsed = z.object({
      date: z.string().refine((value) => !Number.isNaN(Date.parse(value)), {
        message: "Enter a valid date.",
      }),
      entries: z
        .array(
          z.object({
            employeeId: z.string().cuid(),
            date: z.string().refine((value) => !Number.isNaN(Date.parse(value)), {
              message: "Enter a valid date.",
            }),
            status: attendanceStatusEnum,
            notes: z.string().max(240).optional(),
          }),
        )
        .min(1, "Please provide attendance entries."),
    }).parse(input);

    const attendance = await bulkMarkAttendance(
      { entries: parsed.entries },
      {
        id: session.user.id,
        role: session.user.role,
        organizationId: session.user.organizationId,
      },
    );

    revalidatePath(ATTENDANCE_PATH);
    return { success: true, data: attendance };
  } catch (error) {
    return handleActionError(error);
  }
}

export async function editAttendanceAction(
  input: unknown,
): Promise<ActionResult<AttendanceListItem>> {
  try {
    const session = await requireRole(["SUPER_ADMIN", "ADMIN"]);
    const parsed = editAttendanceSchema.parse(input);
    const attendance = await editAttendance(parsed, {
      id: session.user.id,
      role: session.user.role,
      organizationId: session.user.organizationId,
    });
    revalidatePath(ATTENDANCE_PATH);
    return { success: true, data: attendance };
  } catch (error) {
    return handleActionError(error);
  }
}

export async function getAttendanceReportAction(
  input: unknown,
): Promise<ActionResult<unknown>> {
  try {
    const session = await requireAuth();
    const parsed = z.string().regex(/^\d{4}-\d{2}$/, "Month must use YYYY-MM format.").parse(input);
    const report = await getAttendanceReport(
      {
        id: session.user.id,
        role: session.user.role,
        organizationId: session.user.organizationId,
      },
      parsed,
    );
    return { success: true, data: report };
  } catch (error) {
    return handleActionError(error);
  }
}
