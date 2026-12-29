import { z } from "zod";

import { isValidDateOnly } from "../policy/policySchemas";

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const calendarDateSchema = (label: string) =>
  z.string().refine(isValidDateOnly, {
    message: `${label} must be a YYYY-MM-DD date.`,
  });

export const payrollSummaryQuerySchema = z.object({
  month: z.string().regex(MONTH_PATTERN, "month must be YYYY-MM."),
  projectId: z.string().uuid("projectId must be a UUID.").optional(),
  cursor: z
    .string()
    .min(1)
    .refine((value) => decodeSummaryCursor(value) !== null, {
      message: "cursor is invalid.",
    })
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export const payrollExportReqSchema = z.object({
  month: z.string().regex(MONTH_PATTERN, "month must be YYYY-MM."),
  projectId: z.string().uuid("projectId must be a UUID.").optional(),
});

export const payRunsQuerySchema = z.object({
  cursor: z
    .string()
    .min(1)
    .refine((value) => decodeRunCursor(value) !== null, {
      message: "cursor is invalid.",
    })
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export const payRunParamsSchema = z.object({
  id: z.string().uuid("id must be a UUID."),
});

export const draftPayRunReqSchema = z
  .object({
    periodStart: calendarDateSchema("periodStart"),
    periodEnd: calendarDateSchema("periodEnd"),
  })
  .superRefine((value, context) => {
    if (value.periodEnd < value.periodStart) {
      context.addIssue({
        code: "custom",
        path: ["periodEnd"],
        message: "periodEnd must not be before periodStart.",
      });
    }
  });

export const lockPayRunReqSchema = z.object({
  version: z.number().int().min(0, "version must not be negative."),
  acknowledgeUnmarked: z.boolean(),
});

export const voidPayRunReqSchema = z
  .object({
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

export const payLineParamsSchema = z.object({
  id: z.string().uuid("id must be a UUID."),
});

export const payLineReqSchema = z.object({
  paidOn: calendarDateSchema("paidOn"),
  reference: z
    .string()
    .trim()
    .min(1, "reference is required.")
    .max(200, "reference must be at most 200 characters."),
  version: z.number().int().min(0, "version must not be negative."),
});

export const reversePayLineReqSchema = z
  .object({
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

export const adjustmentReqSchema = z
  .object({
    employeeId: z.string().uuid("employeeId must be a UUID."),
    amountPaise: z
      .number()
      .int("amountPaise must be an integer number of paise.")
      .refine((value) => value !== 0, {
        message: "amountPaise must not be zero.",
      }),
    reason: z.string().min(1, "reason is required.").max(500),
    sourceChangeId: z
      .string()
      .uuid("sourceChangeId must be a UUID.")
      .optional(),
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

export const adjustmentsQuerySchema = z.object({
  cursor: z
    .string()
    .min(1)
    .refine((value) => decodeSummaryCursor(value) !== null, {
      message: "cursor is invalid.",
    })
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export const myPayslipsQuerySchema = z.object({
  cursor: z
    .string()
    .min(1)
    .refine((value) => decodeSummaryCursor(value) !== null, {
      message: "cursor is invalid.",
    })
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export type PayrollSummaryQuery = z.infer<typeof payrollSummaryQuerySchema>;
export type PayrollExportReq = z.infer<typeof payrollExportReqSchema>;
export type PayRunsQuery = z.infer<typeof payRunsQuerySchema>;
export type DraftPayRunReq = z.infer<typeof draftPayRunReqSchema>;
export type LockPayRunReq = z.infer<typeof lockPayRunReqSchema>;
export type VoidPayRunReq = z.infer<typeof voidPayRunReqSchema>;
export type PayLineParams = z.infer<typeof payLineParamsSchema>;
export type PayLineReq = z.infer<typeof payLineReqSchema>;
export type ReversePayLineReq = z.infer<typeof reversePayLineReqSchema>;
export type AdjustmentReq = z.infer<typeof adjustmentReqSchema>;
export type AdjustmentsQuery = z.infer<typeof adjustmentsQuerySchema>;
export type MyPayslipsQuery = z.infer<typeof myPayslipsQuerySchema>;

export type SummaryCursor = {
  readonly i: string;
};

export function encodeSummaryCursor(cursor: SummaryCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function decodeSummaryCursor(cursor: string): SummaryCursor | null {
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

export type RunCursor = {
  readonly t: string;
  readonly i: string;
};

export function encodeRunCursor(cursor: RunCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function decodeRunCursor(cursor: string): RunCursor | null {
  try {
    const decoded = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    ) as { t?: unknown; i?: unknown };
    if (
      typeof decoded.t !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(decoded.t) ||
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
