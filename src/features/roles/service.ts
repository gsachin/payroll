import { prisma } from "@/lib/prisma";
import type {  Prisma  } from "@/generated/prisma/client";

export async function getRoles() {
  return prisma.jobRole.findMany({ orderBy: { createdAt: "desc" } });
}

export async function getRole(id: string) {
  return prisma.jobRole.findUnique({ where: { id } });
}

export async function createRole(data: Prisma.JobRoleCreateInput) {
  return prisma.jobRole.create({ data });
}

export async function updateRole(id: string, data: Prisma.JobRoleUpdateInput) {
  return prisma.jobRole.update({ where: { id }, data });
}

export async function deleteRole(id: string) {
  return prisma.jobRole.delete({ where: { id } });
}
