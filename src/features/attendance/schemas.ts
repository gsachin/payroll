import type {  AttendanceStatus  } from "@/generated/prisma/enums";
import { z } from "zod";

export const attendanceStatusEnum = z.enum([
  "PRESENT",
  "ABSENT",
  "HALF_DAY",
  "LEAVE",
  "WORK_FROM_HOME",
  "HOLIDAY",
] as const);

export const attendanceQuerySchema = z.object({
  employeeId: z.string().cuid().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  status: attendanceStatusEnum.optional(),
  page: z.string().optional(),
});

export const markAttendanceSchema = z.object({
  employeeId: z.string().cuid(),
  date: z.string().refine((value) => !Number.isNaN(Date.parse(value)), {
    message: "Enter a valid date.",
  }),
  status: attendanceStatusEnum,
  notes: z.string().max(240).optional(),
});

export const bulkAttendanceSchema = z.object({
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
    .min(1, "Please add at least one attendance record."),
});

export const editAttendanceSchema = z.object({
  id: z.string().cuid(),
  status: attendanceStatusEnum,
  notes: z.string().max(240).optional(),
});

export type AttendanceQueryInput = z.infer<typeof attendanceQuerySchema>;
export type MarkAttendanceInput = z.infer<typeof markAttendanceSchema>;
export type BulkAttendanceInput = z.infer<typeof bulkAttendanceSchema>;
export type EditAttendanceInput = z.infer<typeof editAttendanceSchema>;

export type AttendanceReportRow = {
  employeeId: string;
  employeeName: string;
  totals: Partial<Record<AttendanceStatus, number>>;
  totalDays: number;
};

export type DailyAttendanceRow = {
  employeeId: string;
  employeeName: string;
  organizationId?: string | null;
  organizationName?: string | null;
  assignments?: Array<{
    clientId: string;
    clientName: string;
    projectId: string;
    projectName: string;
    roleName?: string | null;
  }>;
  clientId?: string | null;
  clientName?: string | null;
  projectId?: string | null;
  projectName?: string | null;
  roleName?: string | null;
  status?: AttendanceStatus;
  notes?: string;
};

export type AttendanceListItem = {
  id: string;
  employeeId: string;
  employeeName: string;
  organizationId: string;
  organizationName: string;
  date: string;
  status: AttendanceStatus;
  notes?: string;
  grade?: string | null;
  billRate?: number | null;
  costRate?: number | null;
  nightShiftAllowance?: number | null;
  otherAllowance?: number | null;
  expenses?: number | null;
  expensesRecoverable?: number | null;
  advancesOutstanding?: number | null;
  markedById: string;
  markedByName: string;
  createdAt: string;
  updatedAt: string;
};

export type ActionResult<T = void> =
  | { success: true; data?: T }
  | { success: false; error: string; fieldErrors?: Record<string, string[]>; data?: undefined };
