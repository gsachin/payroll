import { z } from "zod";

const employmentStatusEnum = z.enum(["ACTIVE", "INACTIVE"] as const);
const labourRateTypeEnum = z.enum(["DAILY_WAGE", "PER_DAY_RATE"] as const);

const nameSchema = z
  .string()
  .trim()
  .min(2, "Name must be at least 2 characters.")
  .max(80, "Name must be 80 characters or fewer.");

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Enter a valid email address.")
  .max(255, "Email must be 255 characters or fewer.");

const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(128, "Password must be 128 characters or fewer.")
  .regex(/[A-Z]/, "Password must include at least one uppercase letter.")
  .regex(/[a-z]/, "Password must include at least one lowercase letter.")
  .regex(/[0-9]/, "Password must include at least one number.");

const roleEnum = z.enum(["EMPLOYEE", "ADMIN"] as const);

const mobileSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{10}$/, "Mobile number must be 10 digits.");

const aadhaarSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{12}$/, "Aadhaar number must be 12 digits.");

const panSchema = z
  .string()
  .trim()
  .regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, "PAN number must be in the correct format.");

const urlSchema = z
  .string()
  .trim()
  .url("Enter a valid URL.")
  .optional();

const positiveNumberSchema = z
  .number({ error: "Enter a valid rate." })
  .min(0, "Labour rate must be greater than or equal to 0.");

const dateSchema = z
  .string()
  .trim()
  .refine((value) => {
    const date = new Date(value);
    const now = new Date();
    return !Number.isNaN(date.getTime()) && date <= now;
  }, "Enter a valid date on or before today.")
  .transform((value) => new Date(value));

export const createEmployeeSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  employeeCode: z.string().trim().optional(),
  mobileNumber: mobileSchema,
  aadhaarNumber: aadhaarSchema,
  panNumber: panSchema,
  address: z.string().trim().max(255, "Address must be 255 characters or fewer.").optional(),
  profilePhotoUrl: urlSchema,
  dateOfBirth: dateSchema,
  gender: z.string().trim().min(1, "Select a gender."),
  fatherOrHusbandName: z.string().trim().max(80, "Name must be 80 characters or fewer.").optional(),
  maritalStatus: z.string().trim().optional(),
  bloodGroup: z.string().trim().optional(),
  nationality: z.string().trim().optional(),
  joiningDate: dateSchema.optional(),
  designation: z.string().trim().max(80, "Designation must be 80 characters or fewer.").optional(),
  roleCategory: z.string().trim().max(80, "Role category must be 80 characters or fewer.").optional(),
  skillTrade: z.string().trim().max(80, "Skill or trade must be 80 characters or fewer.").optional(),
  employmentType: z.string().trim().optional(),
  dailyWage: positiveNumberSchema.optional(),
  overtimeRate: positiveNumberSchema.optional(),
  salaryType: z.string().trim().optional(),
  pfNumber: z.string().trim().optional(),
  esiNumber: z.string().trim().optional(),
  uanNumber: z.string().trim().optional(),
  workLocation: z.string().trim().max(120, "Work location must be 120 characters or fewer.").optional(),
  supervisor: z.string().trim().max(120, "Supervisor must be 120 characters or fewer.").optional(),
  status: z.string().trim().optional(),
  addressType: z.string().trim().optional(),
  addressLine1: z.string().trim().max(255, "Address line 1 must be 255 characters or fewer.").optional(),
  addressLine2: z.string().trim().max(255, "Address line 2 must be 255 characters or fewer.").optional(),
  city: z.string().trim().max(120, "City must be 120 characters or fewer.").optional(),
  state: z.string().trim().max(120, "State must be 120 characters or fewer.").optional(),
  pincode: z.string().trim().max(16, "Pincode must be 16 characters or fewer.").optional(),
  organizationId: z.string().cuid().optional(),
  employmentStatus: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  labourRate: z.preprocess(
    (value) => (value === "" || value === undefined || value === null ? undefined : Number(value)),
    z.number().min(0).optional(),
  ),
  labourRateType: z.enum(["DAILY_WAGE", "PER_DAY_RATE"]).optional(),
  role: roleEnum.default("EMPLOYEE"),
  password: z.string().optional(),
  confirmPassword: z.string().optional(),
}).superRefine((data, ctx) => {
  if (data.role === "ADMIN") {
    if (!data.password || !data.confirmPassword) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Password and confirmation are required for admin accounts.", path: ["password"] });
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Password and confirmation are required for admin accounts.", path: ["confirmPassword"] });
    }

    if (data.password !== data.confirmPassword) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Passwords must match.", path: ["confirmPassword"] });
    }

    if (data.password && data.password.length > 0) {
      passwordSchema.parse(data.password);
    }
  }
});

export const updateEmployeeSchema = z
  .object({
    id: z.string().cuid("Invalid employee id."),
    name: nameSchema,
    email: emailSchema,
    employeeCode: z.string().trim().optional(),
    password: z
      .string()
      .max(128, "Password must be 128 characters or fewer.")
      .optional()
      .or(z.literal("")),
    mobileNumber: mobileSchema,
    aadhaarNumber: aadhaarSchema,
    panNumber: panSchema,
    address: z.string().trim().max(255, "Address must be 255 characters or fewer.").optional(),
    profilePhotoUrl: urlSchema,
    dateOfBirth: dateSchema.optional(),
    gender: z.string().trim().optional(),
    fatherOrHusbandName: z.string().trim().max(80, "Name must be 80 characters or fewer.").optional(),
    maritalStatus: z.string().trim().optional(),
    bloodGroup: z.string().trim().optional(),
    nationality: z.string().trim().optional(),
    joiningDate: dateSchema.optional(),
    designation: z.string().trim().max(80, "Designation must be 80 characters or fewer.").optional(),
    roleCategory: z.string().trim().max(80, "Role category must be 80 characters or fewer.").optional(),
    skillTrade: z.string().trim().max(80, "Skill or trade must be 80 characters or fewer.").optional(),
    employmentType: z.string().trim().optional(),
    dailyWage: positiveNumberSchema.optional(),
    overtimeRate: positiveNumberSchema.optional(),
    salaryType: z.string().trim().optional(),
    pfNumber: z.string().trim().optional(),
    esiNumber: z.string().trim().optional(),
    uanNumber: z.string().trim().optional(),
    workLocation: z.string().trim().max(120, "Work location must be 120 characters or fewer.").optional(),
    supervisor: z.string().trim().max(120, "Supervisor must be 120 characters or fewer.").optional(),
    status: z.string().trim().optional(),
    addressType: z.string().trim().optional(),
    addressLine1: z.string().trim().max(255, "Address line 1 must be 255 characters or fewer.").optional(),
    addressLine2: z.string().trim().max(255, "Address line 2 must be 255 characters or fewer.").optional(),
    city: z.string().trim().max(120, "City must be 120 characters or fewer.").optional(),
    state: z.string().trim().max(120, "State must be 120 characters or fewer.").optional(),
    pincode: z.string().trim().max(16, "Pincode must be 16 characters or fewer.").optional(),
    organizationId: z.string().cuid().optional(),
    employmentStatus: z.enum(["ACTIVE", "INACTIVE"]).optional(),
    labourRate: z.preprocess(
      (value) => (value === "" || value === undefined || value === null ? undefined : Number(value)),
      z.number().min(0).optional(),
    ),
    labourRateType: z.enum(["DAILY_WAGE", "PER_DAY_RATE"]).optional(),
  })
  .superRefine((data, ctx) => {
    if (typeof data.password === "string" && data.password.length > 0 && data.password.length < 8) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Password must be at least 8 characters.",
        path: ["password"],
      });
    }
  });

export const deleteEmployeeSchema = z.object({
  id: z.string().cuid("Invalid employee id."),
});

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;
export type DeleteEmployeeInput = z.infer<typeof deleteEmployeeSchema>;

export type EmployeeListItem = {
  id: string;
  name: string;
  employeeCode?: string | null;
  email: string;
  role: "EMPLOYEE" | "ADMIN";
  mobileNumber?: string | null;
  aadhaarNumber?: string | null;
  panNumber?: string | null;
  address?: string | null;
  profilePhotoUrl?: string | null;
  joiningDate?: string | null;
  employmentStatus?: "ACTIVE" | "INACTIVE" | null;
  labourRate?: number | null;
  labourRateType?: "DAILY_WAGE" | "PER_DAY_RATE" | null;
  organizationId?: string | null;
  organizationName?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type EmployeeAuditLogItem = {
  id: string;
  action: "CREATED" | "UPDATED" | "ASSIGNED" | "TRANSFERRED" | "DELETED";
  employeeName: string;
  actorName: string;
  organizationName?: string | null;
  details?: string | null;
  createdAt: string;
};

export type ActionResult<T = void> =
  | { success: true; data?: T }
  | { success: false; error: string; fieldErrors?: Record<string, string[]> };
