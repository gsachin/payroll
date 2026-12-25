import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import ClientProfile from "@/components/clients/ClientProfile";

type Props = {
  params: Promise<{ clientId: string }>;
};

export default async function ClientProfilePage({ params }: Props) {
  const session = await auth();
  if (
    !session?.user ||
    (session.user.role !== "SUPER_ADMIN" && session.user.role !== "ADMIN")
  ) {
    redirect("/login");
  }

  const { clientId } = await params;
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    include: {
      projects: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          name: true,
          code: true,
          status: true,
          startDate: true,
          endDate: true,
          createdAt: true,
        },
      },
      projectAssignments: {
        orderBy: { createdAt: "desc" },
        include: {
          project: { select: { id: true, name: true } },
          jobRole: { select: { name: true } },
          employees: {
            select: {
              employee: {
                select: {
                  id: true,
                  name: true,
                  employeeCode: true,
                  mobileNumber: true,
                  employmentStatus: true,
                },
              },
            },
          },
        },
      },
      invoices: {
        orderBy: { invoiceDate: "desc" },
        select: {
          id: true,
          invoiceNumber: true,
          billingPeriod: true,
          invoiceDate: true,
          invoiceAmount: true,
          status: true,
          createdAt: true,
          project: { select: { name: true } },
        },
      },
    },
  });

  if (!client) notFound();

  const workforceById = new Map<
    string,
    {
      id: string;
      name: string;
      employeeCode: string | null;
      mobileNumber: string | null;
      employmentStatus: string;
      projects: Set<string>;
      roles: Set<string>;
    }
  >();

  client.projectAssignments
    .filter((assignment) => assignment.status === "ACTIVE")
    .forEach((assignment) => {
      assignment.employees.forEach(({ employee }) => {
        const existing = workforceById.get(employee.id) ?? {
          id: employee.id,
          name: employee.name,
          employeeCode: employee.employeeCode,
          mobileNumber: employee.mobileNumber,
          employmentStatus: employee.employmentStatus ?? "UNKNOWN",
          projects: new Set<string>(),
          roles: new Set<string>(),
        };
        existing.projects.add(assignment.project.name);
        if (assignment.jobRole?.name) existing.roles.add(assignment.jobRole.name);
        workforceById.set(employee.id, existing);
      });
    });

  const activity = [
    ...client.projects.map((project) => ({
      id: `project-${project.id}`,
      title: `Project ${project.name} added`,
      detail: `Project status: ${project.status.replaceAll("_", " ")}`,
      createdAt: project.createdAt.toISOString(),
    })),
    ...client.projectAssignments.map((assignment) => ({
      id: `assignment-${assignment.id}`,
      title: `Workforce assignment created for ${assignment.project.name}`,
      detail: `${assignment.employees.length} employee${assignment.employees.length === 1 ? "" : "s"} · ${assignment.status.toLowerCase()}`,
      createdAt: assignment.createdAt.toISOString(),
    })),
    ...client.invoices.map((invoice) => ({
      id: `invoice-${invoice.id}`,
      title: `Invoice ${invoice.invoiceNumber} created`,
      detail: `${invoice.project.name} · ${new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
      }).format(invoice.invoiceAmount)}`,
      createdAt: invoice.createdAt.toISOString(),
    })),
  ]
    .sort(
      (first, second) =>
        new Date(second.createdAt).getTime() -
        new Date(first.createdAt).getTime(),
    )
    .slice(0, 20)

  return (
    <ClientProfile
      client={{
        id: client.id,
        name: client.name,
        legalName: client.legalName,
        gstNumber: client.gstNumber,
        panNumber: client.panNumber,
        businessType: client.businessType,
        industry: client.industry,
        description: client.description,
        contactPersonName: client.contactPersonName,
        designation: client.designation,
        phoneNumber: client.phoneNumber,
        email: client.email,
        addressLine1: client.addressLine1,
        addressLine2: client.addressLine2,
        city: client.city,
        state: client.state,
        pinCode: client.pinCode,
        country: client.country,
        website: client.website,
      }}
      projects={client.projects.map((project) => ({
        ...project,
        startDate: project.startDate?.toISOString() ?? null,
        endDate: project.endDate?.toISOString() ?? null,
        createdAt: project.createdAt.toISOString(),
      }))}
      workforce={Array.from(workforceById.values()).map((member) => ({
        ...member,
        projects: Array.from(member.projects),
        roles: Array.from(member.roles),
      }))}
      invoices={client.invoices.map((invoice) => ({
        ...invoice,
        invoiceDate: invoice.invoiceDate.toISOString(),
        createdAt: invoice.createdAt.toISOString(),
        projectName: invoice.project.name,
      }))}
      activity={activity}
    />
  );
}
