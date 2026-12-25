import { z } from "zod";

export const createClientSchema = z.object({
  name: z.string().trim().min(2, "Client name must be at least 2 characters."),
  legalName: z.string().trim().max(255).optional().or(z.literal("")),
  gstNumber: z.string().trim().max(255).optional().or(z.literal("")),
  panNumber: z.string().trim().max(255).optional().or(z.literal("")),
  businessType: z.string().trim().min(1, "Business type is required."),
  industry: z.string().trim().min(1, "Industry is required."),
  description: z.string().trim().max(2000).optional().or(z.literal("")),
  contactPersonName: z.string().trim().min(2, "Contact person name is required."),
  designation: z.string().trim().max(255).optional().or(z.literal("")),
  phoneNumber: z.string().trim().min(7, "Phone number is required."),
  email: z.string().trim().email("Enter a valid email address."),
  addressLine1: z.string().trim().min(2, "Address line 1 is required."),
  addressLine2: z.string().trim().max(255).optional().or(z.literal("")),
  city: z.string().trim().min(2, "City is required."),
  state: z.string().trim().min(2, "State is required."),
  pinCode: z.string().trim().min(3, "PIN code is required."),
  country: z.string().trim().min(2, "Country is required.").default("India"),
  website: z.string().trim().max(255).optional().or(z.literal("")),
  notes: z.string().trim().max(2000).optional().or(z.literal("")),
});

export type CreateClientInput = z.infer<typeof createClientSchema>;

export type ClientListItem = {
  id: string;
  name: string;
  legalName?: string | null;
  gstNumber?: string | null;
  panNumber?: string | null;
  businessType: string;
  industry: string;
  description?: string | null;
  contactPersonName: string;
  designation?: string | null;
  phoneNumber: string;
  email: string;
  addressLine1: string;
  addressLine2?: string | null;
  city: string;
  state: string;
  pinCode: string;
  country: string;
  website?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ActionResult<T = void> =
  | { success: true; data?: T }
  | { success: false; error: string; fieldErrors?: Record<string, string[]>; data?: undefined };
