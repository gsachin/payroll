import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import ProjectManagementList from "@/components/projects/ProjectManagementList";

type Props = {
  params: { clientId: string } | Promise<{ clientId: string }>;
};

export default async function ClientProjectsPage({ params }: Props) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const resolved = await params;
  const { clientId } = resolved;

  const [client, projects] = await Promise.all([
    prisma.client.findUnique({ where: { id: clientId } }),
    prisma.project.findMany({
      where: { clientId },
      orderBy: { createdAt: "desc" },
      include: { client: { select: { id: true, name: true } } },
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
            <span className="text-slate-400">{client?.name ?? "Client"} Projects</span>
          </nav>
          <h1 className="mt-2 text-4xl font-bold tracking-tight text-slate-900">
            {client?.name ? `${client.name} Projects` : "Client Projects"}
          </h1>
        </div>

        <Link
          href={`/dashboard/clients/${clientId}/projects/add`}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
        >
          <span className="text-lg leading-none">＋</span>
          Add Project
        </Link>
      </div>

      <ProjectManagementList
        projects={projects.map((project) => ({
          id: project.id,
          name: project.name,
          code: project.code,
          client: project.client,
          status: project.status,
        }))}
        title={client?.name ? `${client.name} Projects` : "Client Projects"}
        subtitle={client ? `Manage projects for ${client.name}` : "Manage projects for this client"}
        addProjectHref={`/dashboard/clients/${clientId}/projects/add`}
      />
    </div>
  );
}
