import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import AssignmentManagementList from "@/components/assignments/AssignmentManagementList";

type Props = {
  params: { id: string } | Promise<{ id: string }>;
};

export default async function ProjectAssignmentsPage({ params }: Props) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const resolved = await params;
  const { id: projectId } = resolved;

  const [project, assignments] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      include: { client: { select: { id: true, name: true } } },
    }),
    prisma.projectAssignment.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      include: {
        project: { select: { id: true, name: true, status: true } },
        client: { select: { id: true, name: true } },
        jobRole: { select: { id: true, name: true } },
        supervisor: { select: { id: true, name: true } },
        employees: {
          select: {
            employee: { select: { id: true, name: true } },
            allocationPercent: true,
          },
        },
      },
    }),
  ]);

  if (!project) {
    redirect("/dashboard/projects");
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <div>
          <nav className="text-sm text-slate-500">
            <Link href="/dashboard/projects" className="font-medium text-slate-600">
              Projects
            </Link>
            <span className="mx-2">/</span>
            <span className="text-slate-400">{project.client?.name ?? "Client"} Assignments</span>
          </nav>
          <h1 className="mt-2 text-4xl font-bold tracking-tight text-slate-900">
            {project.name} Assignments
          </h1>
        </div>

        <Link
          href={`/dashboard/projects/${projectId}/assignments/add`}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
        >
          <span className="text-lg leading-none">＋</span>
          Add Assignment
        </Link>
      </div>

      <AssignmentManagementList
        assignments={assignments}
        title={`${project.name} Assignments`}
        subtitle={`Track staffing and allocations for ${project.name}`}
        addAssignmentHref={`/dashboard/projects/${projectId}/assignments/add`}
      />
    </div>
  );
}
