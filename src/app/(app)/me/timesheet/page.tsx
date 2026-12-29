import Link from "next/link";

import { TimesheetForm } from "@/components/web/TimesheetForm";
import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import { getTimesheetView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

function firstValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function MyTimesheetPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string | string[] }>;
}) {
  const { prisma, session, requestId } = await requirePageSession();
  if (session.actor.role !== "EMPLOYEE") {
    return <DeniedState />;
  }
  const params = await searchParams;
  const id = firstValue(params.id);

  let existing = null;
  let notFound = false;
  if (id && id.length > 0) {
    try {
      existing = await getTimesheetView(prisma, session.actor, id, requestId);
    } catch (error) {
      if (error instanceof DomainError && error.code === "NOT_FOUND") {
        notFound = true;
      } else if (error instanceof DomainError && error.code === "FORBIDDEN") {
        return <DeniedState />;
      } else {
        return (
          <ErrorState
            message={
              error instanceof Error ? error.message : "Unable to load timesheet."
            }
            requestId={requestId}
          />
        );
      }
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/me/attendance"
          className="text-sm font-semibold text-indigo-700"
        >
          ← My attendance
        </Link>
        <h1 className="mt-2 text-2xl font-bold">My timesheet</h1>
        <p className="text-sm text-slate-600">
          Record your week and submit it for approval.
        </p>
      </div>

      <form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div>
          <label htmlFor="timesheetId" className="mb-1 block text-sm text-slate-700">
            Open saved timesheet
          </label>
          <input
            id="timesheetId"
            name="id"
            defaultValue={id ?? ""}
            placeholder="Timesheet ID"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
        >
          Load
        </button>
      </form>

      {notFound ? (
        <EmptyState
          title="Timesheet not found"
          description="Check the timesheet ID or start a new timesheet below."
        />
      ) : null}

      {existing ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">Saved week</h2>
          <p className="mt-1 text-sm text-slate-600">
            Week of {existing.weekStart} · {existing.status} · Version{" "}
            {existing.version}
          </p>
        </section>
      ) : null}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">
          {existing ? "Edit timesheet" : "New timesheet"}
        </h2>
        <div className="mt-4">
          <TimesheetForm {...(existing ? { existing } : {})} />
        </div>
      </section>
    </div>
  );
}
