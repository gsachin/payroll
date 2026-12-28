import {  Role  } from "@/generated/prisma/enums";
import { z } from "zod";

const roleEnum = z.enum([
  "SUPER_ADMIN",
  "ADMIN",
  "EMPLOYEE",
  "VIEW_ONLY_ADMIN",
] satisfies [Role, ...Role[]]);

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

const optionalTextField = z.string().trim().max(255).optional().or(z.literal(""));

export const createUserSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema.optional().or(z.literal("")),
  role: roleEnum,
  mobileNumber: z
    .string()
    .trim()
    .regex(/^[0-9]{10}$/, "Mobile number must be 10 digits.")
    .optional(),
  employeeCode: z.string().trim().optional(),
  aadhaarNumber: optionalTextField,
  address: optionalTextField,
  dateOfBirth: optionalTextField,
  gender: optionalTextField,
  fatherOrHusbandName: optionalTextField,
  maritalStatus: optionalTextField,
  bloodGroup: optionalTextField,
  nationality: optionalTextField,
  designation: optionalTextField,
  roleCategory: optionalTextField,
  skillTrade: optionalTextField,
  employmentType: optionalTextField,
  dailyWage: optionalTextField,
  overtimeRate: optionalTextField,
  salaryType: optionalTextField,
  pfNumber: optionalTextField,
  esiNumber: optionalTextField,
  uanNumber: optionalTextField,
  workLocation: optionalTextField,
  supervisor: optionalTextField,
  status: optionalTextField,
  currentAddress: optionalTextField,
  permanentAddress: optionalTextField,
  addressLine1: optionalTextField,
  addressLine2: optionalTextField,
  city: optionalTextField,
  state: optionalTextField,
  pincode: optionalTextField,
  document1: optionalTextField,
  document2: optionalTextField,
  bankName: optionalTextField,
  branchName: optionalTextField,
  bankAccountNumber: optionalTextField,
  ifscCode: optionalTextField,
  emergencyContactNumber: optionalTextField,
  emergencyContactName: optionalTextField,
  emergencyContactRelation: optionalTextField,
  employmentStatus: optionalTextField,
  joiningDate: optionalTextField,
  labourRate: optionalTextField,
  labourRateType: optionalTextField,
  panNumber: optionalTextField,
  profilePhotoUrl: optionalTextField,
  headers: z.array(z.string()).optional(),
}).superRefine((data, ctx) => {
  if (!data.headers && !data.password) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Password is required.",
      path: ["password"],
    });
  }
});

export const updateUserSchema = z
  .object({
    id: z.string().cuid("Invalid user id."),
    name: nameSchema,
    email: emailSchema,
    role: roleEnum,
    mobileNumber: z
      .string()
      .trim()
      .regex(/^[0-9]{10}$/, "Mobile number must be 10 digits.")
      .optional()
      .or(z.literal("")),
    employeeCode: z
      .string()
      .trim()
      .max(80, "Employee code must be 80 characters or fewer.")
      .optional()
      .or(z.literal("")),
    aadhaarNumber: optionalTextField,
    address: optionalTextField,
    dateOfBirth: optionalTextField,
    gender: optionalTextField,
    fatherOrHusbandName: optionalTextField,
    maritalStatus: optionalTextField,
    bloodGroup: optionalTextField,
    nationality: optionalTextField,
    designation: optionalTextField,
    roleCategory: optionalTextField,
    skillTrade: optionalTextField,
    employmentType: optionalTextField,
    dailyWage: optionalTextField,
    overtimeRate: optionalTextField,
    salaryType: optionalTextField,
    pfNumber: optionalTextField,
    esiNumber: optionalTextField,
    uanNumber: optionalTextField,
    workLocation: optionalTextField,
    supervisor: optionalTextField,
    status: optionalTextField,
    currentAddress: optionalTextField,
    permanentAddress: optionalTextField,
    addressLine1: optionalTextField,
    addressLine2: optionalTextField,
    city: optionalTextField,
    state: optionalTextField,
    pincode: optionalTextField,
    document1: optionalTextField,
    document2: optionalTextField,
    bankName: optionalTextField,
    branchName: optionalTextField,
    bankAccountNumber: optionalTextField,
    ifscCode: optionalTextField,
    emergencyContactNumber: optionalTextField,
    emergencyContactName: optionalTextField,
    emergencyContactRelation: optionalTextField,
    employmentStatus: optionalTextField,
    joiningDate: optionalTextField,
    labourRate: optionalTextField,
    labourRateType: optionalTextField,
    panNumber: optionalTextField,
    profilePhotoUrl: optionalTextField,
    password: z
      .string()
      .max(128, "Password must be 128 characters or fewer.")
      .optional()
      .or(z.literal("")),
  })
  .superRefine((data, ctx) => {
    if (data.password && data.password.length > 0 && data.password.length < 8) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Password must be at least 8 characters.",
        path: ["password"],
      });
    }
  });

export const deleteUserSchema = z.object({
  id: z.string().cuid("Invalid user id."),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type DeleteUserInput = z.infer<typeof deleteUserSchema>;

export type UserListItem = {
  id: string;
  name: string;
  email: string;
  mobileNumber?: string | null;
  employeeCode?: string | null;
  aadhaarNumber?: string | null;
  address?: string | null;
  dateOfBirth?: string | null;
  gender?: string | null;
  fatherOrHusbandName?: string | null;
  maritalStatus?: string | null;
  bloodGroup?: string | null;
  nationality?: string | null;
  designation?: string | null;
  roleCategory?: string | null;
  skillTrade?: string | null;
  employmentType?: string | null;
  dailyWage?: string | null;
  overtimeRate?: string | null;
  salaryType?: string | null;
  pfNumber?: string | null;
  esiNumber?: string | null;
  uanNumber?: string | null;
  workLocation?: string | null;
  supervisor?: string | null;
  status?: string | null;
  currentAddress?: string | null;
  permanentAddress?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  document1?: string | null;
  document2?: string | null;
  bankName?: string | null;
  branchName?: string | null;
  bankAccountNumber?: string | null;
  ifscCode?: string | null;
  emergencyContactNumber?: string | null;
  emergencyContactName?: string | null;
  emergencyContactRelation?: string | null;
  employmentStatus?: string | null;
  joiningDate?: string | null;
  labourRate?: string | null;
  labourRateType?: string | null;
  panNumber?: string | null;
  profilePhotoUrl?: string | null;
  organizationName?: string | null;
  role: Role;
  createdAt: string;
  updatedAt: string;
};

export type ActionResult<T = void> =
  | { success: true; data?: T }
  | { success: false; error: string; fieldErrors?: Record<string, string[]>; data?: undefined };
