import {
  CreatePlacementForm,
  UpdatePlacementForm,
} from "@/components/web/SetupForms";
import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import {
  listJobRolesView,
  listPeopleView,
  listPlacementsView,
  listProjectsView,
} from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

export default async function PlacementsPage() {
  const { prisma, session, requestId } = await requirePageSession();
  const canManage =
    session.actor.role === "SUPER_ADMIN" || session.actor.role === "ADMIN";
  let placements: Awaited<ReturnType<typeof listPlacementsView>> | null = null;
  let employees: { id: string; label: string }[] = [];
  let projects: { id: string; label: string }[] = [];
  let jobRoles: { id: string; label: string }[] = [];
  let loadFailure: "forbidden" | "error" | null = null;
  let loadMessage = "";

  try {
    const placementPage = await listPlacementsView(
      prisma,
      session.actor,
      {},
      requestId,
    );
    const options = canManage
      ? await Promise.all([
          listPeopleView(prisma, session.actor, { limit: 200 }, requestId),
          listProjectsView(prisma, session.actor, { limit: 200 }, requestId),
          listJobRolesView(prisma, session.actor, { limit: 200 }, requestId),
        ])
      : null;
    placements = placementPage;
    employees = (options?.[0].data ?? []).map((person) => ({
      id: person.id,
      label: `${person.fullName} (${person.role})`,
    }));
    projects = (options?.[1].data ?? []).map((project) => ({
      id: project.id,
      label: project.name,
    }));
    jobRoles = (options?.[2].data ?? []).map((role) => ({
      id: role.id,
      label: `${role.name} (${role.code})`,
    }));
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      loadFailure = "forbidden";
    } else {
      loadFailure = "error";
      loadMessage =
        error instanceof Error ? error.message : "Unable to load placements.";
    }
  }

  if (loadFailure === "forbidden") {
    return <DeniedState />;
  }
  if (loadFailure === "error" || placements === null) {
    return <ErrorState message={loadMessage || "Unable to load placements."} requestId={requestId} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Placements</h1>
        <p className="text-sm text-slate-600">
          Assign people to projects and job roles.
        </p>
      </div>

      {canManage ? (
        <details className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <summary className="cursor-pointer font-semibold text-indigo-700">
            Assign placement
          </summary>
          <div className="mt-4">
            <CreatePlacementForm
              employees={employees}
              projects={projects}
              jobRoles={jobRoles}
            />
          </div>
        </details>
      ) : (
        <DeniedState message="Only administrators can create or update placements." />
      )}

      {placements.data.length === 0 ? (
        <EmptyState
          title="No placements yet"
          description="Assign an employee to a project and job role."
        />
      ) : (
        <div className="space-y-4">
          {placements.data.map((placement) => (
            <article
              key={placement.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <h2 className="text-lg font-semibold">
                  Placement {placement.id}
                </h2>
                <p className="text-sm text-slate-600">
                  Employee {placement.employeeId} · Project {placement.projectId} ·
                  Role {placement.jobRoleId}
                </p>
                <p className="text-xs text-slate-500">
                  {placement.startDate}
                  {placement.endDate ? ` to ${placement.endDate}` : " onwards"} ·
                  Version {placement.version}
                </p>
              </div>
              {canManage ? (
                <details className="mt-4 rounded-lg border border-slate-200 p-4">
                  <summary className="cursor-pointer text-sm font-semibold text-indigo-700">
                    Edit placement
                  </summary>
                  <div className="mt-4">
                    <UpdatePlacementForm
                      placement={placement}
                      employees={employees}
                      projects={projects}
                      jobRoles={jobRoles}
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
