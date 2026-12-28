import { redirect } from "next/navigation";
import {  Role  } from "@/generated/prisma/enums";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SuperAdminDashboardReports } from "@/components/dashboard/SuperAdminDashboardReports";
import { PageHeader } from "@/components/ui/PageHeader";

export default async function SuperAdminDashboardPage() {
  const session = await auth();
  if (!session?.user || session.user.role !== "SUPER_ADMIN") {
    redirect("/login");
  }

  const [totalUsers, adminCount, superAdminCount, employeeCount, viewOnlyAdminCount] =
    await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { role: Role.ADMIN } }),
      prisma.user.count({ where: { role: Role.SUPER_ADMIN } }),
      prisma.user.count({ where: { role: Role.EMPLOYEE } }),
      prisma.user.count({ where: { role: Role.VIEW_ONLY_ADMIN } }),
    ]);

  const now = new Date();
  const attendanceStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1),
  );
  const attendanceEnd = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
  );

  const [attendanceRecords, activeAssignments, invoices, recentAssignments] =
    await Promise.all([
      prisma.attendance.findMany({
        where: { date: { gte: attendanceStart, lt: attendanceEnd } },
        select: { date: true, status: true },
        orderBy: { date: "asc" },
      }),
      prisma.projectAssignment.findMany({
        where: { status: "ACTIVE" },
        select: {
          project: { select: { id: true, name: true } },
          client: { select: { name: true } },
          employees: {
            where: { employee: { employmentStatus: "ACTIVE" } },
            select: { employee: { select: { id: true } } },
          },
        },
      }),
      prisma.invoice.findMany({
        orderBy: { invoiceDate: "desc" },
        include: {
          client: { select: { name: true } },
          project: { select: { name: true } },
        },
      }),
      prisma.projectAssignmentEmployee.findMany({
        where: {
          assignment: { status: "ACTIVE" },
          employee: { employmentStatus: "ACTIVE" },
        },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          id: true,
          createdAt: true,
          employee: {
            select: { name: true, designation: true, skillTrade: true },
          },
          assignment: {
            select: {
              client: { select: { name: true } },
              project: { select: { name: true } },
              jobRole: { select: { name: true } },
            },
          },
        },
      }),
    ]);

  const projectCounts = new Map<
    string,
    { id: string; label: string; employeeIds: Set<string> }
  >();
  for (const assignment of activeAssignments) {
    const projectCount = projectCounts.get(assignment.project.id) ?? {
      id: assignment.project.id,
      label: `${assignment.client.name} - ${assignment.project.name}`,
      employeeIds: new Set<string>(),
    };
    for (const { employee } of assignment.employees) {
      projectCount.employeeIds.add(employee.id);
    }
    projectCounts.set(assignment.project.id, projectCount);
  }

  const workforceByProject = [...projectCounts.values()]
    .map(({ id, label, employeeIds }) => ({
      id,
      label,
      employeeCount: employeeIds.size,
    }))
    .sort((left, right) => right.employeeCount - left.employeeCount);

  const outstandingByClient = new Map<string, { name: string; amount: number }>();
  for (const invoice of invoices) {
    const outstanding = outstandingByClient.get(invoice.clientId) ?? {
      name: invoice.client.name,
      amount: 0,
    };
    outstanding.amount += invoice.invoiceAmount;
    outstandingByClient.set(invoice.clientId, outstanding);
  }

  const dashboardReports = {
    currentMonth: now.toISOString().slice(0, 7),
    attendance: attendanceRecords.map((record) => ({
      date: record.date.toISOString(),
      status: record.status,
    })),
    workforceByProject: workforceByProject.slice(0, 5),
    totalProjectAssignments: workforceByProject.reduce(
      (total, project) => total + project.employeeCount,
      0,
    ),
    outstandingByClient: [...outstandingByClient.entries()]
      .map(([id, client]) => ({ id, ...client }))
      .sort((left, right) => right.amount - left.amount)
      .slice(0, 5),
    totalOutstanding: [...outstandingByClient.values()].reduce(
      (total, client) => total + client.amount,
      0,
    ),
    recentInvoices: invoices.slice(0, 5).map((invoice) => ({
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      clientName: invoice.client.name,
      projectName: invoice.project.name,
      amount: invoice.invoiceAmount,
      invoiceDate: invoice.invoiceDate.toISOString(),
      status: invoice.status,
    })),
    recentAssignments: recentAssignments.map((assignment) => ({
      id: assignment.id,
      employeeName: assignment.employee.name,
      projectName: `${assignment.assignment.client.name} - ${assignment.assignment.project.name}`,
      roleName:
        assignment.assignment.jobRole?.name ??
        assignment.employee.designation ??
        assignment.employee.skillTrade ??
        "—",
      assignedAt: assignment.createdAt.toISOString(),
    })),
    lastUpdatedAt: now.toISOString(),
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Super Admin Dashboard"
        subtitle="Full system access. Manage users, settings, and platform-wide configuration."
        titleClassName="text-3xl tracking-normal"
        subtitleClassName="text-slate-600"
      />

      <section className="grid gap-4 sm:grid-cols-5">
        <StatCard label="Total users" value={totalUsers} />
        <StatCard label="Super admins" value={superAdminCount} />
        <StatCard label="Admins" value={adminCount} />
        <StatCard label="Employees" value={employeeCount} />
        <StatCard label="View-only admins" value={viewOnlyAdminCount} />
      </section>

      <SuperAdminDashboardReports {...dashboardReports} />
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-card">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-2 text-3xl font-bold text-slate-900">{value}</p>
    </div>
  );
}
