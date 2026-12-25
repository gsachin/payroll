import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { getProject } from "@/features/projects/service";
import { listEmployees } from "@/features/employees/service";
import AssignEmployeesPanel from "@/components/projects/AssignEmployeesPanel";

type Props = { params: { id: string } | Promise<{ id: string }> };

export default async function AddAssignmentPage({ params }: Props) {
  const session = await auth();
  if (!session?.user || (session.user.role !== "SUPER_ADMIN" && session.user.role !== "ADMIN")) {
    redirect("/login");
  }
  const resolved = await params;
  const projectId = resolved?.id;

  if (!projectId) {
    redirect("/dashboard/projects");
  }

  const project = await getProject(projectId);
  if (!project) redirect("/dashboard/projects");

  // fetch employees for available list
  const { employees } = await listEmployees({ role: session.user.role, organizationId: session.user.organizationId ?? null }, { perPage: 200, activeOnly: true });

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <div>
          <nav className="text-sm text-slate-500">
            <Link href="/dashboard/projects" className="font-medium text-slate-500 hover:text-slate-700">
              Projects
            </Link>
            <span className="mx-2">›</span>
            <span className="font-medium text-slate-700">Add Assignment</span>
          </nav>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-2">Assign Employees</h1>
          <p className="mt-1 text-sm text-slate-600">Assign employees to this project. Employees will be added to attendance and payroll for this project.</p>
        </div>
      </div>

      {/* Client component handles interactive selection */}
      {/* @ts-expect-error Server -> Client */}
      <AssignEmployeesPanel project={project} initialEmployees={employees} />
    </div>
  );
}
