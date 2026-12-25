import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import AddProjectForm from "@/components/projects/AddProjectForm";

type Props = {
  params: { clientId: string } | Promise<{ clientId: string }>;
};

export default async function AddClientProjectPage({ params }: Props) {
  const session = await auth();
  if (!session?.user || (session.user.role !== "SUPER_ADMIN" && session.user.role !== "ADMIN")) {
    redirect("/login");
  }

  const resolved = await params;
  const { clientId } = resolved;

  const [client, users] = await Promise.all([
    prisma.client.findUnique({ where: { id: clientId } }),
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
            <Link href="/dashboard/clients" className="font-medium text-slate-600">
              Clients
            </Link>
            <span className="mx-2">/</span>
            <Link href={`/dashboard/clients/${clientId}/projects`} className="font-medium text-slate-600">
              {client?.name ?? "Client Projects"}
            </Link>
            <span className="mx-2">/</span>
            <span className="text-slate-400">Add Project</span>
          </nav>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">Add Project</h1>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <AddProjectForm
          clientId={clientId}
          users={users.map((user) => ({ id: user.id, name: user.name }))}
          clientName={client?.name ?? ""}
          redirectPath={`/dashboard/clients/${clientId}/projects`}
        />
      </div>
    </div>
  );
}
