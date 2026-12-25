import { prisma } from "@/lib/prisma";
import type { CreateClientInput } from "@/features/clients/schemas";

export async function createClient(data: CreateClientInput) {
  return prisma.client.create({
    data: {
      name: data.name,
      legalName: data.legalName || null,
      gstNumber: data.gstNumber || null,
      panNumber: data.panNumber || null,
      businessType: data.businessType,
      industry: data.industry,
      description: data.description || null,
      contactPersonName: data.contactPersonName,
      designation: data.designation || null,
      phoneNumber: data.phoneNumber,
      email: data.email,
      addressLine1: data.addressLine1,
      addressLine2: data.addressLine2 || null,
      city: data.city,
      state: data.state,
      pinCode: data.pinCode,
      country: data.country,
      website: data.website || null,
      notes: data.notes || null,
    },
  });
}

export async function getClients() {
  return prisma.client.findMany({
    orderBy: { createdAt: "desc" },
  });
}
