import Link from "next/link";

import { UpdateProjectForm } from "@/components/web/SetupForms";
import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import { listClientsView, listProjectsView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

export default async function ProjectsPage() {
  const { prisma, session, requestId } = await requirePageSession();
  const canManage =
    session.actor.role === "SUPER_ADMIN" || session.actor.role === "ADMIN";
  let projects: Awaited<ReturnType<typeof listProjectsView>> | null = null;
  let clientOptions: { id: string; label: string }[] = [];
  let loadFailure: "forbidden" | "error" | null = null;
  let loadMessage = "";

  try {
    const [projectPage, clients] = await Promise.all([
      listProjectsView(prisma, session.actor, {}, requestId),
      canManage
        ? listClientsView(prisma, session.actor, {}, requestId)
        : Promise.resolve({ data: [], meta: { hasMore: false } }),
    ]);
    projects = projectPage;
    clientOptions = clients.data.map((client) => ({
      id: client.id,
      label: client.name,
    }));
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      loadFailure = "forbidden";
    } else {
      loadFailure = "error";
      loadMessage =
        error instanceof Error ? error.message : "Unable to load projects.";
    }
  }

  if (loadFailure === "forbidden") {
    return <DeniedState />;
  }
  if (loadFailure === "error" || projects === null) {
    return <ErrorState message={loadMessage || "Unable to load projects."} requestId={requestId} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Projects</h1>
          <p className="text-sm text-slate-600">
            Client and internal project sites.
          </p>
        </div>
        {canManage ? (
          <Link
            href="/projects/new"
            className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            New project
          </Link>
        ) : null}
      </div>

      {projects.data.length === 0 ? (
        <EmptyState
          title="No projects yet"
          description="Create a client project or an internal project."
        />
      ) : (
        <div className="space-y-4">
          {projects.data.map((project) => (
            <article
              key={project.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">{project.name}</h2>
                  <p className="text-sm text-slate-600">
                    {project.kind} · {project.status} · {project.startDate}
                    {project.endDate ? ` to ${project.endDate}` : ""}
                  </p>
                  {project.siteCity ? (
                    <p className="text-xs text-slate-500">
                      Site: {project.siteAddress ?? ""} {project.siteCity},{" "}
                      {project.siteState ?? ""} {project.sitePinCode ?? ""}
                    </p>
                  ) : null}
                </div>
              </div>
              {canManage ? (
                <details className="mt-4 rounded-lg border border-slate-200 p-4">
                  <summary className="cursor-pointer text-sm font-semibold text-indigo-700">
                    Edit project
                  </summary>
                  <div className="mt-4">
                    <UpdateProjectForm
                      project={project}
                      clients={clientOptions}
                    />
                  </div>
                </details>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
