import { z } from "zod";

import { isValidDateOnly } from "../policy/policySchemas";

export const PERSON_ROLES = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "EMPLOYEE",
  "VIEWER",
] as const;

export const PERSON_STATUSES = ["ACTIVE", "INACTIVE", "ARCHIVED"] as const;

const MOBILE_PATTERN = /^[6-9]\d{9}$/;
const AADHAAR_PATTERN = /^[2-9]\d{11}$/;
const BANK_ACCOUNT_PATTERN = /^\d{6,20}$/;
const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;

function normalizeMobile(value: string): string {
  let digits = value.replace(/[^\d]/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  }
  return digits;
}

function normalizeAadhaar(value: string): string {
  return value.replace(/[^\d]/g, "");
}

function normalizeBankAccount(value: string): string {
  return value.replace(/[\s-]/g, "");
}

function normalizeIfsc(value: string): string {
  return value.trim().toUpperCase();
}

const fullNameField = z
  .string()
  .trim()
  .min(2, "fullName must be at least 2 characters.")
  .max(255, "fullName must be at most 255 characters.");

const roleField = z.enum(PERSON_ROLES);

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .email("email must be a valid email address.")
  .max(255, "email must be at most 255 characters.");

const mobileField = z
  .string()
  .trim()
  .transform(normalizeMobile)
  .refine((value) => MOBILE_PATTERN.test(value), {
    message: "mobile must be a valid 10-digit Indian mobile number.",
  });

const joinedOnField = z
  .string()
  .trim()
  .refine(isValidDateOnly, {
    message: "joinedOn must be a YYYY-MM-DD date.",
  });

const bankAccountNameField = z
  .string()
  .trim()
  .min(1, "bankAccountName must not be empty.")
  .max(120, "bankAccountName must be at most 120 characters.");

const bankAccountNumberField = z
  .string()
  .trim()
  .transform(normalizeBankAccount)
  .refine((value) => BANK_ACCOUNT_PATTERN.test(value), {
    message: "bankAccountNumber must be 6 to 20 digits.",
  });

const bankIfscField = z
  .string()
  .trim()
  .transform(normalizeIfsc)
  .refine((value) => IFSC_PATTERN.test(value), {
    message: "bankIfsc must be a valid IFSC code.",
  });

const idNumberField = z
  .string()
  .trim()
  .transform(normalizeAadhaar)
  .refine((value) => AADHAAR_PATTERN.test(value), {
    message: "idNumber must be a valid 12-digit Aadhaar number.",
  });

const addressField = z
  .string()
  .trim()
  .max(500, "address must be at most 500 characters.");

export const listPeopleQuerySchema = z.object({
  q: z.string().trim().max(255).optional(),
  status: z.enum(PERSON_STATUSES).optional(),
  role: z.enum(PERSON_ROLES).optional(),
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export const personIdParamsSchema = z.object({
  id: z.string().uuid("id must be a UUID."),
});

export const personCreateSchema = z
  .object({
    fullName: fullNameField,
    role: roleField,
    email: emailField.optional(),
    mobile: mobileField.optional(),
    joinedOn: joinedOnField,
    bankAccountName: bankAccountNameField.optional(),
    bankAccountNumber: bankAccountNumberField.optional(),
    bankIfsc: bankIfscField.optional(),
    idNumber: idNumberField.optional(),
    address: addressField.optional(),
  })
  .superRefine((value, context) => {
    if (value.email === undefined && value.mobile === undefined) {
      context.addIssue({
        code: "custom",
        path: ["email"],
        message: "Either email or mobile is required.",
      });
    }
  });

export const personUpdateSchema = z
  .object({
    fullName: fullNameField.optional(),
    role: roleField.optional(),
    email: emailField.optional(),
    mobile: mobileField.optional(),
    version: z.number().int().min(1),
  })
  .superRefine((value, context) => {
    if (
      value.fullName === undefined &&
      value.role === undefined &&
      value.email === undefined &&
      value.mobile === undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["body"],
        message: "At least one field must be updated.",
      });
    }
  });

export const archivePersonSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, "reason is required.")
    .max(500, "reason must be at most 500 characters."),
  version: z.number().int().min(1),
});

export type ListPeopleQuery = z.infer<typeof listPeopleQuerySchema>;
export type PersonCreateInput = z.infer<typeof personCreateSchema>;
export type PersonUpdateInput = z.infer<typeof personUpdateSchema>;
export type ArchivePersonInput = z.infer<typeof archivePersonSchema>;
