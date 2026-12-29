import Link from "next/link";

import { MarkAttendanceForm } from "@/components/web/AttendanceForms";
import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import { getRosterView, listProjectsView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

function firstValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{
    projectId?: string | string[];
    date?: string | string[];
  }>;
}) {
  const { prisma, session, requestId } = await requirePageSession();
  if (
    session.actor.role !== "SUPER_ADMIN" &&
    session.actor.role !== "ADMIN" &&
    session.actor.role !== "SUPERVISOR"
  ) {
    return <DeniedState />;
  }
  const params = await searchParams;
  const projectParam = firstValue(params.projectId);
  const dateParam = firstValue(params.date);
  const today = new Date().toISOString().slice(0, 10);
  const selectedDate = dateParam && dateParam.length > 0 ? dateParam : today;

  let projects: { id: string; name: string }[];
  try {
    const projectPage = await listProjectsView(
      prisma,
      session.actor,
      { limit: 100 },
      requestId,
    );
    projects = projectPage.data.map((project) => ({
      id: project.id,
      name: project.name,
    }));
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    return (
      <ErrorState
        message={
          error instanceof Error ? error.message : "Unable to load projects."
        }
        requestId={requestId}
      />
    );
  }

  const selectedProjectId = projectParam ?? projects[0]?.id ?? "";
  let roster = null;
  if (selectedProjectId.length > 0) {
    try {
      roster = await getRosterView(
        prisma,
        session.actor,
        { projectId: selectedProjectId, date: selectedDate },
        requestId,
      );
    } catch (error) {
      if (error instanceof DomainError && error.code === "FORBIDDEN") {
        return <DeniedState />;
      }
      return (
        <ErrorState
          message={
            error instanceof Error ? error.message : "Unable to load roster."
          }
          requestId={requestId}
        />
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Attendance</h1>
          <p className="text-sm text-slate-600">
            Mark daily attendance for a project roster.
          </p>
        </div>
        <div className="flex gap-2 text-sm font-semibold">
          <Link href="/attendance/report" className="text-indigo-700">
            Attendance report
          </Link>
        </div>
      </div>

      <form
        method="get"
        className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-3"
      >
        <div>
          <label htmlFor="rosterProject" className="mb-1 block text-sm text-slate-700">
            Project
          </label>
          <select
            id="rosterProject"
            name="projectId"
            defaultValue={selectedProjectId}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="rosterDate" className="mb-1 block text-sm text-slate-700">
            Work date
          </label>
          <input
            id="rosterDate"
            name="date"
            type="date"
            defaultValue={selectedDate}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div className="self-end">
          <button
            type="submit"
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
          >
            Load roster
          </button>
        </div>
      </form>

      {projects.length === 0 ? (
        <EmptyState
          title="No projects available"
          description="Create a project and placements before marking attendance."
          action={
            <Link href="/projects/new" className="text-sm font-semibold text-indigo-700">
              Create project
            </Link>
          }
        />
      ) : roster && roster.rows.length === 0 ? (
        <EmptyState
          title="No placements on this roster"
          description="Add placements that cover the selected work date."
        />
      ) : roster ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold">Roster · {roster.date}</h2>
              <p className="text-sm text-slate-600">
                {roster.rows.length} placement(s) ·{" "}
                {roster.locked ? "Period locked" : "Period open"}
              </p>
            </div>
          </div>
          <MarkAttendanceForm
            projectId={roster.projectId}
            date={roster.date}
            locked={roster.locked}
            rows={roster.rows.map((row) => ({
              placementId: row.placementId,
              name: row.name,
              ...(row.status !== undefined ? { status: row.status } : {}),
              isNightShift: row.isNightShift,
              version: row.version,
              expected: row.expected,
            }))}
          />
          <div className="mt-4 flex flex-wrap gap-3 text-sm">
            {roster.rows
              .filter((row) => row.dayId !== undefined)
              .map((row) => (
                <Link
                  key={row.placementId}
                  href={`/attendance/days/${row.dayId}`}
                  className="font-semibold text-indigo-700 hover:underline"
                >
                  Open {row.name || "day"} history
                </Link>
              ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
