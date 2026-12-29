import { z } from "zod";

import { isValidDateOnly } from "../policy/policySchemas";

export const REQUEST_TYPES = [
  "LEAVE",
  "EXPENSE",
  "TIMESHEET",
  "PAY_QUERY",
  "ASK_PAYROLL_ADMIN",
  "PROFILE_CHANGE",
] as const;

export const REQUEST_STATUSES = [
  "WAITING",
  "APPROVED",
  "RETURNED",
  "REJECTED",
  "ANSWERED",
  "CANCELLED",
] as const;

export const TIMESHEET_STATUSES = [
  "PRESENT",
  "HALF_DAY",
  "WFH",
  "LEAVE",
  "ABSENT",
  "HOLIDAY",
  "WEEKLY_OFF",
] as const;

export const PROFILE_CHANGE_FIELDS = [
  "fullName",
  "mobile",
  "bankAccountName",
  "bankAccountNumber",
  "bankIfsc",
  "idNumber",
] as const;

export const SENSITIVE_PROFILE_CHANGE_FIELDS = new Set<string>([
  "mobile",
  "bankAccountName",
  "bankAccountNumber",
  "bankIfsc",
  "idNumber",
]);

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const calendarDateSchema = z
  .string()
  .refine(isValidDateOnly, { message: "must be a YYYY-MM-DD date." });

const uuidSchema = z.string().uuid("must be a UUID.");

const nonBlankText = (max: number) =>
  z
    .string()
    .min(1, "must not be empty.")
    .max(max, `must be at most ${max} characters.`)
    .refine((value) => value.trim().length > 0, {
      message: "must not be blank.",
    });

export const requestCreateSchema = z
  .object({
    type: z.enum(REQUEST_TYPES, {
      message: "type is invalid.",
    }),
    leaveTypeId: uuidSchema.optional(),
    fromDate: calendarDateSchema.optional(),
    toDate: calendarDateSchema.optional(),
    amountPaise: z
      .number()
      .int("amountPaise must be an integer.")
      .positive("amountPaise must be positive.")
      .optional(),
    expenseDate: calendarDateSchema.optional(),
    category: nonBlankText(100).optional(),
    receiptFileId: uuidSchema.optional(),
    workDate: calendarDateSchema.optional(),
    message: nonBlankText(4000).optional(),
    changes: z.record(z.string(), z.unknown()).optional(),
  })
  .superRefine((value, context) => {
    if (value.type === "TIMESHEET") {
      context.addIssue({
        code: "custom",
        path: ["type"],
        message: "TIMESHEET requests are created through POST /timesheets.",
      });
    }

    if (value.type === "LEAVE") {
      if (!value.leaveTypeId) {
        context.addIssue({
          code: "custom",
          path: ["leaveTypeId"],
          message: "leaveTypeId is required for LEAVE requests.",
        });
      }
      if (!value.fromDate) {
        context.addIssue({
          code: "custom",
          path: ["fromDate"],
          message: "fromDate is required for LEAVE requests.",
        });
      }
      if (!value.toDate) {
        context.addIssue({
          code: "custom",
          path: ["toDate"],
          message: "toDate is required for LEAVE requests.",
        });
      }
      if (
        value.fromDate &&
        value.toDate &&
        isValidDateOnly(value.fromDate) &&
        isValidDateOnly(value.toDate) &&
        value.toDate < value.fromDate
      ) {
        context.addIssue({
          code: "custom",
          path: ["toDate"],
          message: "toDate must be on or after fromDate.",
        });
      }
    }

    if (value.type === "EXPENSE") {
      if (value.amountPaise === undefined) {
        context.addIssue({
          code: "custom",
          path: ["amountPaise"],
          message: "amountPaise is required for EXPENSE requests.",
        });
      }
      if (!value.expenseDate) {
        context.addIssue({
          code: "custom",
          path: ["expenseDate"],
          message: "expenseDate is required for EXPENSE requests.",
        });
      }
      if (!value.category) {
        context.addIssue({
          code: "custom",
          path: ["category"],
          message: "category is required for EXPENSE requests.",
        });
      }
      if (!value.receiptFileId) {
        context.addIssue({
          code: "custom",
          path: ["receiptFileId"],
          message: "A receipt file is required for EXPENSE requests.",
        });
      }
    }

    if (value.type === "PAY_QUERY" || value.type === "ASK_PAYROLL_ADMIN") {
      if (!value.category) {
        context.addIssue({
          code: "custom",
          path: ["category"],
          message: "category is required for payroll queries.",
        });
      }
      if (!value.message) {
        context.addIssue({
          code: "custom",
          path: ["message"],
          message: "message is required for payroll queries.",
        });
      }
    }

    if (value.type === "PROFILE_CHANGE") {
      const changes = value.changes;
      if (
        !changes ||
        Array.isArray(changes) ||
        Object.keys(changes).length === 0
      ) {
        context.addIssue({
          code: "custom",
          path: ["changes"],
          message: "changes must contain at least one profile field.",
        });
        return;
      }
      for (const [key, fieldValue] of Object.entries(changes)) {
        if (
          !(PROFILE_CHANGE_FIELDS as readonly string[]).includes(key)
        ) {
          context.addIssue({
            code: "custom",
            path: ["changes", key],
            message: "Unsupported profile change field.",
          });
          continue;
        }
        if (
          typeof fieldValue !== "string" ||
          fieldValue.trim().length === 0 ||
          fieldValue.length > 255
        ) {
          context.addIssue({
            code: "custom",
            path: ["changes", key],
            message: "Profile field must be a non-empty string.",
          });
        }
      }
    }
  });

export type RequestCreateInput = z.infer<typeof requestCreateSchema>;

export type RequestCursor = {
  readonly c: string;
  readonly i: string;
};

export function encodeRequestCursor(cursor: RequestCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function decodeRequestCursor(cursor: string): RequestCursor | null {
  try {
    const decoded = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    ) as { c?: unknown; i?: unknown };
    if (
      typeof decoded.c !== "string" ||
      Number.isNaN(Date.parse(decoded.c)) ||
      typeof decoded.i !== "string" ||
      !UUID_PATTERN.test(decoded.i)
    ) {
      return null;
    }
    return { c: decoded.c, i: decoded.i };
  } catch {
    return null;
  }
}

export const requestListQuerySchema = z.object({
  status: z.enum(REQUEST_STATUSES).optional(),
  type: z.enum(REQUEST_TYPES).optional(),
  cursor: z
    .string()
    .min(1)
    .refine((value) => decodeRequestCursor(value) !== null, {
      message: "cursor is invalid.",
    })
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export type RequestListQuery = z.infer<typeof requestListQuerySchema>;

export const requestIdParamsSchema = z.object({
  id: uuidSchema,
});

export const requestMessageBodySchema = z.object({
  body: nonBlankText(4000),
});

export type RequestMessageBodyInput = z.infer<
  typeof requestMessageBodySchema
>;

export const requestDecisionSchema = z
  .object({
    decision: z.enum(["APPROVE", "RETURN", "REJECT"], {
      message: "decision is invalid.",
    }),
    comment: z.string().max(4000).optional(),
    approvedAmountPaise: z
      .number()
      .int("approvedAmountPaise must be an integer.")
      .min(0, "approvedAmountPaise must not be negative.")
      .optional(),
    version: z.number().int().min(0, "version must not be negative."),
  })
  .superRefine((value, context) => {
    if (
      (value.decision === "RETURN" || value.decision === "REJECT") &&
      (!value.comment || value.comment.trim().length === 0)
    ) {
      context.addIssue({
        code: "custom",
        path: ["comment"],
        message: "comment is required when returning or rejecting a request.",
      });
    }
  });

export type RequestDecisionInput = z.infer<typeof requestDecisionSchema>;

export const requestCancelSchema = z.object({
  reason: nonBlankText(1000),
  version: z.number().int().min(0, "version must not be negative."),
});

export type RequestCancelInput = z.infer<typeof requestCancelSchema>;

const timesheetDaySchema = z.object({
  workDate: calendarDateSchema,
  placementId: uuidSchema.optional(),
  status: z.enum(TIMESHEET_STATUSES, {
    message: "status is invalid.",
  }),
  note: z.string().max(1000).optional(),
});

function isMondayDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return date.getUTCDay() === 1;
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

export const timesheetSaveSchema = z
  .object({
    weekStart: calendarDateSchema.refine(isMondayDate, {
      message: "weekStart must be a Monday.",
    }),
    days: z
      .array(timesheetDaySchema)
      .min(1, "days must contain at least one day.")
      .max(7, "days must contain at most seven days."),
    submit: z.boolean(),
    version: z.number().int().min(0, "version must not be negative."),
  })
  .superRefine((value, context) => {
    if (!isValidDateOnly(value.weekStart)) return;
    const weekStart = new Date(`${value.weekStart}T00:00:00.000Z`);
    const weekEnd = addDays(weekStart, 6);
    const seen = new Set<string>();
    value.days.forEach((day, index) => {
      if (seen.has(day.workDate)) {
        context.addIssue({
          code: "custom",
          path: ["days", index, "workDate"],
          message: "days must not contain duplicate workDate values.",
        });
      }
      seen.add(day.workDate);
      if (isValidDateOnly(day.workDate)) {
        const workDate = new Date(`${day.workDate}T00:00:00.000Z`);
        if (workDate < weekStart || workDate > weekEnd) {
          context.addIssue({
            code: "custom",
            path: ["days", index, "workDate"],
            message: "workDate must fall within the timesheet week.",
          });
        }
      }
    });
  });

export type TimesheetSaveInput = z.infer<typeof timesheetSaveSchema>;

export const timesheetIdParamsSchema = z.object({
  id: uuidSchema,
});
