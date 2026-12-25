import { prisma } from "@/lib/prisma";

export async function getAssignments() {
  return prisma.projectAssignment.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      project: { select: { id: true, name: true, status: true } },
      client: { select: { id: true, name: true } },
      jobRole: { select: { id: true, name: true } },
      supervisor: { select: { id: true, name: true } },
      employees: {
        where: { employee: { employmentStatus: "ACTIVE" } },
        select: {
          employee: { select: { id: true, name: true } },
          allocationPercent: true,
        },
      },
    },
  });
}

export async function getAssignmentsByProject(projectId: string) {
  return prisma.projectAssignment.findMany({
    where: { projectId },
    orderBy: { createdAt: "desc" },
    include: {
      project: { select: { id: true, name: true, status: true, client: { select: { id: true, name: true } } } },
      client: { select: { id: true, name: true } },
      jobRole: { select: { id: true, name: true } },
      supervisor: { select: { id: true, name: true } },
      employees: {
        where: { employee: { employmentStatus: "ACTIVE" } },
        select: {
          employee: { select: { id: true, name: true } },
          allocationPercent: true,
        },
      },
    },
  });
}
