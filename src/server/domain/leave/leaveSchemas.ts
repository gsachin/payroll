import { z } from "zod";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_ANNUAL_DAYS = 9999.99;

const codeSchema = z
  .string()
  .trim()
  .min(1, "code is required.")
  .max(40, "code must be at most 40 characters.");

const nameSchema = z
  .string()
  .trim()
  .min(1, "name is required.")
  .max(255, "name must be at most 255 characters.");

const annualDaysSchema = z
  .number()
  .finite("annualDays must be a finite number.")
  .min(0, "annualDays must not be negative.")
  .max(MAX_ANNUAL_DAYS, "annualDays is too large.")
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6,
    "annualDays must have at most two decimal places.",
  );

export const leaveTypeCreateSchema = z.object({
  code: codeSchema,
  name: nameSchema,
  paid: z.boolean(),
  billable: z.boolean(),
  annualDays: annualDaysSchema,
  active: z.boolean().optional(),
});

export const leaveTypeUpdateSchema = z
  .object({
    code: codeSchema.optional(),
    name: nameSchema.optional(),
    paid: z.boolean().optional(),
    billable: z.boolean().optional(),
    annualDays: annualDaysSchema.optional(),
    active: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided.",
  });

export const leaveTypeIdParamsSchema = z.object({
  id: z.string().uuid("id must be a UUID."),
});

export type LeaveCursor = {
  readonly c: string;
  readonly i: string;
};

export function encodeLeaveCursor(cursor: LeaveCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function decodeLeaveCursor(cursor: string): LeaveCursor | null {
  try {
    const decoded = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    ) as { c?: unknown; i?: unknown };
    if (
      typeof decoded.c !== "string" ||
      decoded.c.length === 0 ||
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

const cursorSchema = z
  .string()
  .min(1)
  .refine((value) => decodeLeaveCursor(value) !== null, {
    message: "cursor is invalid.",
  })
  .optional();

const limitSchema = z.coerce.number().int().min(1).max(200).optional();

export const leaveTypesQuerySchema = z.object({
  cursor: cursorSchema,
  limit: limitSchema,
});

export const leaveBalancesQuerySchema = z.object({
  cursor: cursorSchema,
  limit: limitSchema,
});

export type LeaveTypeCreateInput = z.infer<typeof leaveTypeCreateSchema>;
export type LeaveTypeUpdateInput = z.infer<typeof leaveTypeUpdateSchema>;
export type LeaveTypeIdParams = z.infer<typeof leaveTypeIdParamsSchema>;
export type LeaveTypesQuery = z.infer<typeof leaveTypesQuerySchema>;
export type LeaveBalancesQuery = z.infer<typeof leaveBalancesQuerySchema>;
