import Link from "next/link";

import {
  CreateAdjustmentForm,
  DraftPayRunForm,
  ExportPayrollForm,
} from "@/components/web/PayrollForms";
import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { formatPaiseInr } from "@/server/domain/policy/rules";
import { DomainError } from "@/server/platform/errors";
import {
  getPayrollSummaryView,
  listAdjustmentsView,
  listPayRunsView,
  listPeopleView,
  listProjectsView,
} from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

function firstValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function PayrollPage({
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
  const canManage =
    session.actor.role === "SUPER_ADMIN" || session.actor.role === "ADMIN";

  let summary;
  let projects: { id: string; name: string }[];
  let runs: Awaited<ReturnType<typeof listPayRunsView>> | null = null;
  let adjustments: Awaited<ReturnType<typeof listAdjustmentsView>> | null = null;
  let employees: { id: string; name: string }[] = [];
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
    summary = await getPayrollSummaryView(
      prisma,
      session.actor,
      {
        month,
        ...(projectId && projectId.length > 0 ? { projectId } : {}),
      },
      requestId,
    );
    if (canManage) {
      const [runPage, adjustmentPage, peoplePage] = await Promise.all([
        listPayRunsView(prisma, session.actor, { limit: 100 }, requestId),
        listAdjustmentsView(prisma, session.actor, { limit: 100 }, requestId),
        listPeopleView(prisma, session.actor, { limit: 200 }, requestId),
      ]);
      runs = runPage;
      adjustments = adjustmentPage;
      employees = peoplePage.data.map((person) => ({
        id: person.id,
        name: `${person.fullName} (${person.role})`,
      }));
    }
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    return (
      <ErrorState
        message={error instanceof Error ? error.message : "Unable to load payroll."}
        requestId={requestId}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Payroll</h1>
          <p className="text-sm text-slate-600">
            Monthly payroll preview, exports, pay runs and adjustments.
          </p>
        </div>
        {canManage ? (
          <Link href="/advances" className="text-sm font-semibold text-indigo-700">
            Advances and recoveries
          </Link>
        ) : null}
      </div>

      <form
        method="get"
        className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-3"
      >
        <div>
          <label htmlFor="payrollMonth" className="mb-1 block text-sm text-slate-700">
            Month
          </label>
          <input
            id="payrollMonth"
            name="month"
            type="month"
            defaultValue={month}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="payrollProject" className="mb-1 block text-sm text-slate-700">
            Project
          </label>
          <select
            id="payrollProject"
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
          <ExportPayrollForm defaultMonth={month} projects={projects} />
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Payroll summary · {month}</h2>
        {summary.data.length === 0 ? (
          <EmptyState
            title="No payroll rows"
            description="No payable days or adjustments were found for this period."
          />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-3">Employee</th>
                  <th className="px-3 py-3">Payable days</th>
                  <th className="px-3 py-3">Gross</th>
                  <th className="px-3 py-3">Net</th>
                  <th className="px-3 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {summary.data.map((line) => (
                  <tr key={line.id} className="border-t border-slate-100">
                    <td className="px-3 py-3 font-medium">{line.name}</td>
                    <td className="px-3 py-3">{line.payableDays}</td>
                    <td className="px-3 py-3">{formatPaiseInr(line.grossPaise)}</td>
                    <td className="px-3 py-3 font-semibold">
                      {formatPaiseInr(line.netPaise)}
                    </td>
                    <td className="px-3 py-3">{line.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {canManage ? (
        <>
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold">Draft pay run</h2>
            <div className="mt-4">
              <DraftPayRunForm />
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Pay runs</h2>
            {runs && runs.data.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-3">Period</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-3 py-3">Lines</th>
                      <th className="px-3 py-3">Unmarked days</th>
                      <th className="px-3 py-3">Version</th>
                      <th className="px-3 py-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {runs.data.map((run) => (
                      <tr key={run.id} className="border-t border-slate-100">
                        <td className="px-3 py-3">
                          {run.periodStart} → {run.periodEnd}
                        </td>
                        <td className="px-3 py-3">{run.status}</td>
                        <td className="px-3 py-3">{run.lines.length}</td>
                        <td className="px-3 py-3">{run.unmarkedDays}</td>
                        <td className="px-3 py-3">{run.version}</td>
                        <td className="px-3 py-3 text-right">
                          <Link
                            href={`/payroll/runs/${run.id}`}
                            className="font-semibold text-indigo-700 hover:underline"
                          >
                            Open
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                title="No pay runs yet"
                description="Draft a pay run for a period to review and lock salary lines."
              />
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold">Create adjustment</h2>
            <div className="mt-4">
              <CreateAdjustmentForm employees={employees} />
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Adjustments</h2>
            {adjustments && adjustments.data.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-3">Employee</th>
                      <th className="px-3 py-3">Amount</th>
                      <th className="px-3 py-3">Reason</th>
                      <th className="px-3 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adjustments.data.map((adjustment) => (
                      <tr key={adjustment.id} className="border-t border-slate-100">
                        <td className="px-3 py-3 font-mono text-xs">
                          {adjustment.employeeId}
                        </td>
                        <td className="px-3 py-3">
                          {formatPaiseInr(adjustment.amountPaise)}
                        </td>
                        <td className="px-3 py-3">{adjustment.reason}</td>
                        <td className="px-3 py-3">{adjustment.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                title="No adjustments"
                description="Manual bonus or deduction adjustments will appear here."
              />
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
