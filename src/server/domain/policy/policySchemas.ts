import { z } from "zod";

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidDateOnly(value: string): boolean {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

const rationalSchema = z
  .object({
    numerator: z.number().int().min(0),
    denominator: z.number().int().min(1),
  })
  .refine((value) => value.numerator <= value.denominator, {
    message: "Day fraction must be between 0 and 1.",
  });

const fractionSchema = z.union([rationalSchema, z.number().min(0).max(1)]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function validateFractionMap(
  value: unknown,
  fieldPath: (string | number)[],
  context: z.RefinementCtx,
): void {
  if (value === undefined) return;
  if (!isPlainObject(value)) {
    context.addIssue({
      code: "custom",
      path: fieldPath,
      message: "Day fractions must be an object keyed by attendance status.",
    });
    return;
  }
  for (const [status, fraction] of Object.entries(value)) {
    if (status.length === 0) {
      context.addIssue({
        code: "custom",
        path: [...fieldPath, status],
        message: "Attendance status key must not be empty.",
      });
      continue;
    }
    const parsed = fractionSchema.safeParse(fraction);
    if (!parsed.success) {
      context.addIssue({
        code: "custom",
        path: [...fieldPath, status],
        message:
          "Day fraction must be a rational with positive denominator or a number between 0 and 1.",
      });
    }
  }
}

export const policyRulesSchema = z
  .custom<Record<string, unknown>>(isPlainObject, {
    message: "rules must be a JSON object.",
  })
  .superRefine((rules, context) => {
    validateFractionMap(rules.payDayFractions, ["payDayFractions"], context);
    validateFractionMap(rules.billDayFractions, ["billDayFractions"], context);
  });

export const policyInputSchema = z.object({
  versionNo: z.number().int().min(1).optional(),
  projectId: z.string().uuid().optional(),
  effectiveFrom: z
    .string()
    .refine(isValidDateOnly, { message: "effectiveFrom must be a YYYY-MM-DD date." }),
  rules: policyRulesSchema,
});

export const getPolicyQuerySchema = z.object({
  projectId: z.string().uuid().optional(),
});

export const auditLogQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export const organizationUpdateSchema = z.object({
  name: z.string().trim().min(1),
  legalName: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  stateCode: z
    .string()
    .regex(/^[A-Z]{2}$/, { message: "stateCode must be two uppercase letters." })
    .optional(),
  pinCode: z.string().max(12).optional(),
  gstin: z.string().max(20).optional(),
  version: z.number().int().min(1),
});

export type PolicyInput = z.infer<typeof policyInputSchema>;
export type GetPolicyQuery = z.infer<typeof getPolicyQuerySchema>;
export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;
export type OrganizationUpdateInput = z.infer<typeof organizationUpdateSchema>;
