import { z } from "zod";

import { isValidDateOnly } from "../policy/policySchemas";
import { isFutureWorkDate } from "../policy/rules";

export const ATTENDANCE_STATUSES = [
  "PRESENT",
  "HALF_DAY",
  "WFH",
  "LEAVE",
  "ABSENT",
  "HOLIDAY",
  "WEEKLY_OFF",
] as const;

export const MARK_SOURCES = ["WEB", "ANDROID_ONLINE", "ANDROID_OFFLINE"] as const;

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const calendarDateSchema = z
  .string()
  .refine(isValidDateOnly, { message: "date must be a YYYY-MM-DD date." });

const batchDateSchema = calendarDateSchema.superRefine((value, context) => {
  if (!isValidDateOnly(value)) {
    return;
  }
  if (isFutureWorkDate(value)) {
    context.addIssue({
      code: "custom",
      message: "date must not be in the future.",
    });
  }
});

const markRowSchema = z.object({
  placementId: z.string().uuid("placementId must be a UUID."),
  status: z.enum(ATTENDANCE_STATUSES),
  isNightShift: z.boolean(),
  baseVersion: z.number().int().min(0, "baseVersion must not be negative."),
  leaveTypeId: z.string().uuid("leaveTypeId must be a UUID.").optional(),
});

export const rosterQuerySchema = z.object({
  projectId: z.string().uuid("projectId must be a UUID."),
  date: calendarDateSchema,
});

export const batchBodySchema = z
  .object({
    projectId: z.string().uuid("projectId must be a UUID."),
    date: batchDateSchema,
    source: z.enum(MARK_SOURCES),
    rows: z.array(markRowSchema).min(1, "rows must contain at least one entry."),
  })
  .superRefine((value, context) => {
    const seen = new Set<string>();
    value.rows.forEach((row, index) => {
      if (seen.has(row.placementId)) {
        context.addIssue({
          code: "custom",
          path: ["rows", index, "placementId"],
          message: "rows must not contain duplicate placementId values.",
        });
      }
      seen.add(row.placementId);
    });
  });

export type AttendanceCursor = {
  readonly d: string;
  readonly i: string;
};

export function encodeAttendanceCursor(cursor: AttendanceCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function decodeAttendanceCursor(
  cursor: string,
): AttendanceCursor | null {
  try {
    const decoded = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    ) as { d?: unknown; i?: unknown };
    if (typeof decoded.d !== "string" || !isValidDateOnly(decoded.d)) {
      return null;
    }
    if (typeof decoded.i !== "string" || !UUID_PATTERN.test(decoded.i)) {
      return null;
    }
    return { d: decoded.d, i: decoded.i };
  } catch {
    return null;
  }
}

export const myAttendanceQuerySchema = z.object({
  month: z.string().regex(MONTH_PATTERN, "month must be YYYY-MM."),
  cursor: z
    .string()
    .min(1)
    .refine((value) => decodeAttendanceCursor(value) !== null, {
      message: "cursor is invalid.",
    })
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export const dayIdParamsSchema = z.object({
  id: z.string().uuid("id must be a UUID."),
});

export const correctReqSchema = z
  .object({
    status: z.enum(ATTENDANCE_STATUSES),
    isNightShift: z.boolean(),
    reason: z.string().min(1, "reason is required.").max(500),
    version: z.number().int().min(0, "version must not be negative."),
  })
  .superRefine((value, context) => {
    if (value.reason.trim().length === 0) {
      context.addIssue({
        code: "custom",
        path: ["reason"],
        message: "reason must not be blank.",
      });
    }
  });

export type HistoryCursor = {
  readonly t: string;
  readonly i: string;
};

export function encodeHistoryCursor(cursor: HistoryCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function decodeHistoryCursor(cursor: string): HistoryCursor | null {
  try {
    const decoded = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    ) as { t?: unknown; i?: unknown };
    if (
      typeof decoded.t !== "string" ||
      Number.isNaN(Date.parse(decoded.t)) ||
      typeof decoded.i !== "string" ||
      !UUID_PATTERN.test(decoded.i)
    ) {
      return null;
    }
    return { t: decoded.t, i: decoded.i };
  } catch {
    return null;
  }
}

export const dayHistoryQuerySchema = z.object({
  cursor: z
    .string()
    .min(1)
    .refine((value) => decodeHistoryCursor(value) !== null, {
      message: "cursor is invalid.",
    })
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export type ReportCursor = {
  readonly i: string;
};

export function encodeReportCursor(cursor: ReportCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function decodeReportCursor(cursor: string): ReportCursor | null {
  try {
    const decoded = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    ) as { i?: unknown };
    if (typeof decoded.i !== "string" || !UUID_PATTERN.test(decoded.i)) {
      return null;
    }
    return { i: decoded.i };
  } catch {
    return null;
  }
}

export const reportQuerySchema = z.object({
  month: z.string().regex(MONTH_PATTERN, "month must be YYYY-MM."),
  projectId: z.string().uuid("projectId must be a UUID.").optional(),
  cursor: z
    .string()
    .min(1)
    .refine((value) => decodeReportCursor(value) !== null, {
      message: "cursor is invalid.",
    })
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export const exportReqSchema = z.object({
  month: z.string().regex(MONTH_PATTERN, "month must be YYYY-MM."),
  projectId: z.string().uuid("projectId must be a UUID.").optional(),
});

export type RosterQuery = z.infer<typeof rosterQuerySchema>;
export type BatchBody = z.infer<typeof batchBodySchema>;
export type MarkRowInput = z.infer<typeof markRowSchema>;
export type MyAttendanceQuery = z.infer<typeof myAttendanceQuerySchema>;
export type DayIdParams = z.infer<typeof dayIdParamsSchema>;
export type CorrectReq = z.infer<typeof correctReqSchema>;
export type DayHistoryQuery = z.infer<typeof dayHistoryQuerySchema>;
export type ReportQuery = z.infer<typeof reportQuerySchema>;
export type ExportReq = z.infer<typeof exportReqSchema>;
