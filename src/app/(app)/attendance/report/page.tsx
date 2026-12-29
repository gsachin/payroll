import Link from "next/link";

import { AttendanceExportForm } from "@/components/web/AttendanceForms";
import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import { getAttendanceReportView, listProjectsView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

function firstValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function AttendanceReportPage({
  searchParams,
}: {
  searchParams: Promise<{
    month?: string | string[];
    projectId?: string | string[];
  }>;
}) {
  const { prisma, session, requestId } = await requirePageSession();
  const params = await searchParams;
  const currentMonth = new Date().toISOString().slice(0, 7);
  const month = firstValue(params.month) ?? currentMonth;
  const projectId = firstValue(params.projectId);

  let report;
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
    report = await getAttendanceReportView(
      prisma,
      session.actor,
      {
        month,
        ...(projectId && projectId.length > 0 ? { projectId } : {}),
      },
      requestId,
    );
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    return (
      <ErrorState
        message={
          error instanceof Error ? error.message : "Unable to load attendance report."
        }
        requestId={requestId}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/attendance" className="text-sm font-semibold text-indigo-700">
          ← Back to attendance
        </Link>
        <h1 className="mt-2 text-2xl font-bold">Attendance report</h1>
        <p className="text-sm text-slate-600">
          Monthly status counts per employee and unmarked days.
        </p>
      </div>

      <form
        method="get"
        className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-3"
      >
        <div>
          <label htmlFor="reportMonth" className="mb-1 block text-sm text-slate-700">
            Month
          </label>
          <input
            id="reportMonth"
            name="month"
            type="month"
            defaultValue={month}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="reportProject" className="mb-1 block text-sm text-slate-700">
            Project
          </label>
          <select
            id="reportProject"
            name="projectId"
            defaultValue={projectId ?? ""}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">All projects</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </div>
        <div className="self-end">
          <button
            type="submit"
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
          >
            Apply filters
          </button>
        </div>
      </form>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Export</h2>
        <div className="mt-4">
          <AttendanceExportForm defaultMonth={month} projects={projects} />
        </div>
      </section>

      {report.data.length === 0 ? (
        <EmptyState
          title="No attendance rows"
          description="There are no placements or attendance marks for this period and project."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-3">Employee</th>
                <th className="px-3 py-3">Present</th>
                <th className="px-3 py-3">Half day</th>
                <th className="px-3 py-3">WFH</th>
                <th className="px-3 py-3">Leave</th>
                <th className="px-3 py-3">Absent</th>
                <th className="px-3 py-3">Holiday</th>
                <th className="px-3 py-3">Weekly off</th>
                <th className="px-3 py-3">Unmarked</th>
              </tr>
            </thead>
            <tbody>
              {report.data.map((row) => (
                <tr key={row.employeeId} className="border-t border-slate-100">
                  <td className="px-3 py-3 font-medium">{row.name}</td>
                  <td className="px-3 py-3">{row.present}</td>
                  <td className="px-3 py-3">{row.halfDay}</td>
                  <td className="px-3 py-3">{row.wfh}</td>
                  <td className="px-3 py-3">{row.leave}</td>
                  <td className="px-3 py-3">{row.absent}</td>
                  <td className="px-3 py-3">{row.holiday}</td>
                  <td className="px-3 py-3">{row.weeklyOff}</td>
                  <td className="px-3 py-3 font-semibold">{row.unmarked}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
