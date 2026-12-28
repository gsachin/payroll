import { z } from "zod";

import { isValidDateOnly } from "../policy/policySchemas";

const MAX_SAFE_PAISE = Number.MAX_SAFE_INTEGER;

export const listSetupQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export const setupIdParamsSchema = z.object({
  id: z.string().uuid("id must be a UUID."),
});

export const CLIENT_STATUSES = ["ACTIVE", "ARCHIVED"] as const;
export const PROJECT_KINDS = ["CLIENT", "INTERNAL"] as const;
export const PROJECT_STATUSES = [
  "PLANNING",
  "ACTIVE",
  "ON_HOLD",
  "COMPLETED",
  "CANCELLED",
] as const;

const STATE_CODE_PATTERN = /^[A-Z]{2}$/;
const PIN_CODE_PATTERN = /^\d{6}$/;

const clientFields = {
  name: z
    .string()
    .trim()
    .min(1, "name is required.")
    .max(255, "name must be at most 255 characters."),
  addressLine: z
    .string()
    .trim()
    .min(1, "addressLine is required.")
    .max(500, "addressLine must be at most 500 characters."),
  city: z
    .string()
    .trim()
    .min(1, "city is required.")
    .max(120, "city must be at most 120 characters."),
  state: z
    .string()
    .trim()
    .min(1, "state is required.")
    .max(120, "state must be at most 120 characters."),
  stateCode: z
    .string()
    .trim()
    .regex(STATE_CODE_PATTERN, "stateCode must be two uppercase letters."),
  pinCode: z
    .string()
    .trim()
    .regex(PIN_CODE_PATTERN, "pinCode must be six digits."),
  country: z
    .string()
    .trim()
    .min(2, "country is required.")
    .max(60, "country must be at most 60 characters."),
  gstin: z.string().trim().max(20).optional(),
  contactName: z.string().trim().max(255).optional(),
  contactMobile: z.string().trim().max(20).optional(),
  status: z.enum(CLIENT_STATUSES).optional(),
};

export const clientCreateSchema = z.object(clientFields);

export const clientUpdateSchema = z.object({
  ...clientFields,
  version: z.number().int().min(1),
});

const projectFields = {
  kind: z.enum(PROJECT_KINDS),
  clientId: z.string().uuid("clientId must be a UUID.").optional(),
  name: z
    .string()
    .trim()
    .min(1, "name is required.")
    .max(255, "name must be at most 255 characters."),
  status: z.enum(PROJECT_STATUSES),
  startDate: z
    .string()
    .refine(isValidDateOnly, { message: "startDate must be a YYYY-MM-DD date." }),
  endDate: z
    .string()
    .refine(isValidDateOnly, { message: "endDate must be a YYYY-MM-DD date." })
    .optional(),
  siteAddress: z.string().trim().max(500).optional(),
  siteCity: z.string().trim().max(120).optional(),
  siteState: z.string().trim().max(120).optional(),
  siteStateCode: z
    .string()
    .trim()
    .regex(STATE_CODE_PATTERN, "siteStateCode must be two uppercase letters.")
    .optional(),
  sitePinCode: z
    .string()
    .trim()
    .regex(PIN_CODE_PATTERN, "sitePinCode must be six digits.")
    .optional(),
};

function validateProject(
  value: {
    kind: (typeof PROJECT_KINDS)[number];
    clientId?: string;
    startDate: string;
    endDate?: string;
  },
  context: z.RefinementCtx,
) {
  if (value.kind === "CLIENT" && !value.clientId) {
    context.addIssue({
      code: "custom",
      path: ["clientId"],
      message: "clientId is required for CLIENT projects.",
    });
  }
  if (value.kind === "INTERNAL" && value.clientId) {
    context.addIssue({
      code: "custom",
      path: ["clientId"],
      message: "Internal projects must not have a clientId.",
    });
  }
  if (value.endDate && value.endDate < value.startDate) {
    context.addIssue({
      code: "custom",
      path: ["endDate"],
      message: "endDate must not be before startDate.",
    });
  }
}

export const projectCreateSchema = z
  .object(projectFields)
  .superRefine(validateProject);

export const projectUpdateSchema = z
  .object({
    ...projectFields,
    version: z.number().int().min(1),
  })
  .superRefine(validateProject);

const paiseSchema = z
  .number()
  .int("Rate must be an integer number of paise.")
  .min(0, "Rate must not be negative.")
  .max(MAX_SAFE_PAISE, "Rate exceeds the safe integer range.");

const roleFields = {
  code: z
    .string()
    .trim()
    .min(1, "code is required.")
    .max(40, "code must be at most 40 characters.")
    .regex(
      /^[A-Za-z0-9][A-Za-z0-9_-]*$/,
      "code must start with a letter or digit and contain only letters, digits, underscores or hyphens.",
    )
    .transform((value) => value.toUpperCase()),
  name: z
    .string()
    .trim()
    .min(1, "name is required.")
    .max(255, "name must be at most 255 characters."),
  billRatePaise: paiseSchema,
  costRatePaise: paiseSchema,
  nightAllowancePaise: paiseSchema,
  otherAllowancePaise: paiseSchema,
  active: z.boolean().optional(),
};

export const jobRoleCreateSchema = z.object(roleFields);

export const jobRoleUpdateSchema = z.object({
  ...roleFields,
  version: z.number().int().min(1),
});

export const placementListQuerySchema = z.object({
  projectId: z.string().uuid("projectId must be a UUID.").optional(),
  employeeId: z.string().uuid("employeeId must be a UUID.").optional(),
  date: z
    .string()
    .refine(isValidDateOnly, { message: "date must be a YYYY-MM-DD date." })
    .optional(),
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

const placementFields = {
  employeeId: z.string().uuid("employeeId must be a UUID."),
  projectId: z.string().uuid("projectId must be a UUID."),
  jobRoleId: z.string().uuid("jobRoleId must be a UUID."),
  supervisorId: z.string().uuid("supervisorId must be a UUID.").optional(),
  startDate: z
    .string()
    .refine(isValidDateOnly, { message: "startDate must be a YYYY-MM-DD date." }),
  endDate: z
    .string()
    .refine(isValidDateOnly, { message: "endDate must be a YYYY-MM-DD date." })
    .optional(),
  endReason: z.string().trim().max(500).optional(),
  billRatePaise: paiseSchema.optional(),
  costRatePaise: paiseSchema.optional(),
  nightAllowancePaise: paiseSchema.optional(),
  otherAllowancePaise: paiseSchema.optional(),
  defaultNightShift: z.boolean().optional(),
  weeklyOffDays: z
    .array(
      z
        .number()
        .int("weeklyOffDays entries must be integers.")
        .min(1, "weeklyOffDays entries must be ISO weekdays 1 to 7.")
        .max(7, "weeklyOffDays entries must be ISO weekdays 1 to 7."),
    )
    .max(7, "weeklyOffDays must not contain more than 7 entries.")
    .refine(
      (days) => new Set(days).size === days.length,
      "weeklyOffDays must not contain duplicate days.",
    )
    .optional(),
};

function validatePlacementDates(
  value: { startDate: string; endDate?: string },
  context: z.RefinementCtx,
) {
  if (value.endDate && value.endDate < value.startDate) {
    context.addIssue({
      code: "custom",
      path: ["endDate"],
      message: "endDate must not be before startDate.",
    });
  }
}

export const placementCreateSchema = z
  .object(placementFields)
  .superRefine(validatePlacementDates);

export const placementUpdateSchema = z
  .object({
    ...placementFields,
    version: z.number().int().min(1),
  })
  .superRefine(validatePlacementDates);

export const holidayCreateSchema = z.object({
  projectId: z.string().uuid("projectId must be a UUID.").optional(),
  date: z
    .string()
    .refine(isValidDateOnly, { message: "date must be a YYYY-MM-DD date." }),
  name: z
    .string()
    .trim()
    .min(1, "name is required.")
    .max(255, "name must be at most 255 characters."),
  paid: z.boolean(),
  billable: z.boolean(),
});

export type ListSetupQuery = z.infer<typeof listSetupQuerySchema>;
export type SetupIdParams = z.infer<typeof setupIdParamsSchema>;
export type ClientCreateInput = z.infer<typeof clientCreateSchema>;
export type ClientUpdateInput = z.infer<typeof clientUpdateSchema>;
export type ProjectCreateInput = z.infer<typeof projectCreateSchema>;
export type ProjectUpdateInput = z.infer<typeof projectUpdateSchema>;
export type JobRoleCreateInput = z.infer<typeof jobRoleCreateSchema>;
export type JobRoleUpdateInput = z.infer<typeof jobRoleUpdateSchema>;
export type PlacementListQuery = z.infer<typeof placementListQuerySchema>;
export type PlacementCreateInput = z.infer<typeof placementCreateSchema>;
export type PlacementUpdateInput = z.infer<typeof placementUpdateSchema>;
export type HolidayCreateInput = z.infer<typeof holidayCreateSchema>;
