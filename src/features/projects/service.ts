import { prisma } from "@/lib/prisma";
import type { CreateProjectInput } from "@/features/projects/schemas";
import type { ProjectStatus } from "@/generated/prisma/enums";

export async function createProject(data: CreateProjectInput) {
  if (!data.clientId) {
    throw new Error("Client is required to create a project.");
  }

  const start = data.startDate ? new Date(data.startDate) : null;
  const end = data.endDate ? new Date(data.endDate) : null;
  let durationDays: number | null = null;
  if (start && end) {
    const diff = end.getTime() - start.getTime();
    durationDays = Math.ceil(diff / (1000 * 60 * 60 * 24));
  }

  return prisma.project.create({
    data: {
      clientId: data.clientId,
      name: data.name,
      code: data.code || null,
      description: data.description || null,
      type: data.type || null,
      category: data.category || null,
      status: (data.status as ProjectStatus | undefined) || undefined,
      ownerId: data.ownerId || null,
      siteInchargeId: data.siteInchargeId || null,
      accountManagerId: data.accountManagerId || null,
      budget: data.budget ?? null,
      startDate: start,
      endDate: end,
      durationDays: durationDays ?? null,
      country: data.country || undefined,
      state: data.state || undefined,
      city: data.city || undefined,
      pinCode: data.pinCode || null,
      address: data.address || null,
      siteArea: data.siteArea || null,
    },
  });
}

export async function getProjectsByClient(clientId: string) {
  return prisma.project.findMany({ where: { clientId }, orderBy: { createdAt: "desc" } });
}

export async function getProject(id?: string | null) {
  if (!id) return null;
  return prisma.project.findUnique({ where: { id } });
}

export async function getProjects() {
  return prisma.project.findMany({ orderBy: { createdAt: "desc" }, include: { client: { select: { id: true, name: true } } } });
}
