import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getClients } from "@/features/clients/service";
import { getProjects } from "@/features/projects/service";
import { getRoles } from "@/features/roles/service";
import { listEmployees } from "@/features/employees/service";
import AssignmentFormScreen from "@/components/assignments/AssignmentFormScreen";

export default async function AddAssignmentFormPage() {
  const session = await auth();

  if (!session?.user || (session.user.role !== "SUPER_ADMIN" && session.user.role !== "ADMIN")) {
    redirect("/login");
  }

  const [clients, projects, roles, employeeResult] = await Promise.all([
    getClients(),
    getProjects(),
    getRoles(),
    listEmployees({ role: session.user.role, organizationId: session.user.organizationId ?? null }, { perPage: 200, activeOnly: true }),
  ]);

  return (
    <AssignmentFormScreen
      clients={clients}
      projects={projects}
      roles={roles}
      employees={employeeResult.employees}
    />
  );
}
