import Link from "next/link";
import RoleForm from "@/components/roles/RoleForm";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getRole } from "@/features/roles/service";

export default async function EditRolePage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();

  if (!session?.user || (session.user.role !== "SUPER_ADMIN" && session.user.role !== "ADMIN")) {
    redirect("/login");
  }

  const { id } = await params;
  const role = await getRole(id);
  if (!role) redirect("/dashboard/roles");

  const initialData = {
    id: role.id,
    code: role.code,
    name: role.name,
    projectId: role.projectId ?? undefined,
    grade: role.grade ?? undefined,
    billRate: role.billRate ?? 0,
    costRate: role.costRate ?? 0,
    nightShiftAllowance: role.nightShiftAllowance ?? 0,
    otherAllowance: role.otherAllowance ?? 0,
    status: role.status ?? "ACTIVE",
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <div>
          <nav className="text-sm text-slate-500">
            <Link href="/dashboard/roles" className="text-slate-600 font-medium">Roles</Link>
            <span className="mx-2">/</span>
            <span className="text-slate-400">Edit Role</span>
          </nav>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-2">Edit Role</h1>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-card">
        {/* @ts-expect-error Server Component passed to Client */}
        <RoleForm initialData={initialData} />
      </div>
    </div>
  );
}
