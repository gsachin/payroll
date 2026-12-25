import { z } from "zod";

const optionalCuid = z.preprocess((value) => (value === "" ? undefined : value), z.string().cuid().optional());

export const createProjectSchema = z.object({
  clientId: z.string().cuid(),
  name: z.string().trim().min(2, "Project name must be at least 2 characters."),
  code: z.string().trim().max(255).optional().or(z.literal("")),
  type: z.string().trim().max(255).optional().or(z.literal("")),
  category: z.string().trim().max(255).optional().or(z.literal("")),
  description: z.string().trim().max(2000).optional().or(z.literal("")),
  status: z.enum(["PLANNING", "ACTIVE", "COMPLETED", "ON_HOLD", "CANCELLED"]).optional(),
  ownerId: optionalCuid,
  siteInchargeId: optionalCuid,
  accountManagerId: optionalCuid,
  budget: z.preprocess((v) => (v === "" ? undefined : Number(v)), z.number().optional()),
  startDate: z.string().min(1, "Start date is required"),
  endDate: z.string().min(1, "Estimated end date is required"),
  durationDays: z.preprocess((v) => (v === "" ? undefined : Number(v)), z.number().optional()),
  country: z.string().trim().min(1).optional().or(z.literal("India")),
  state: z.string().trim().min(1).optional().or(z.literal("Maharashtra")),
  city: z.string().trim().min(1).optional().or(z.literal("Mumbai")),
  pinCode: z.string().trim().min(1, "Pin Code is required"),
  address: z.string().trim().min(2, "Address is required"),
  siteArea: z.string().trim().max(500).optional().or(z.literal("")),
});

export type CreateProjectInput = z.infer<typeof createProjectSchema>;

export type ProjectListItem = {
  id: string;
  clientId: string;
  name: string;
  code?: string | null;
  description?: string | null;
  type?: string | null;
  category?: string | null;
  status: string;
  ownerId?: string | null;
  budget?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ActionResult<T = void> =
  | { success: true; data?: T }
  | { success: false; error: string; fieldErrors?: Record<string, string[]>; data?: undefined };
