import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import AddProjectForm from "@/components/projects/AddProjectForm";

export default async function AddProjectPage() {
  const session = await auth();
  if (!session?.user || (session.user.role !== "SUPER_ADMIN" && session.user.role !== "ADMIN")) {
    redirect("/login");
  }

  const [clients, users] = await Promise.all([
    prisma.client.findMany({
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true },
    }),
    prisma.user.findMany({
      where: { role: { in: ["SUPER_ADMIN", "ADMIN", "EMPLOYEE"] } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <div>
          <nav className="text-sm text-slate-500">
            <Link href="/dashboard/projects" className="text-slate-600 font-medium">Projects</Link>
            <span className="mx-2">/</span>
            <span className="text-slate-400">Add Project</span>
          </nav>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-2">Add Project</h1>
        </div>
      </div>

      <AddProjectForm
        clientOptions={clients}
        users={users}
        redirectPath="/dashboard/projects"
      />
    </div>
  );
}
