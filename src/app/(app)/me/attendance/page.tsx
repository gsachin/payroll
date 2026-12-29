import Link from "next/link";

import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import { getMyAttendanceView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

function firstValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function MyAttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string | string[] }>;
}) {
  const { prisma, session, requestId } = await requirePageSession();
  const params = await searchParams;
  const currentMonth = new Date().toISOString().slice(0, 7);
  const month = firstValue(params.month) ?? currentMonth;
  let page;
  try {
    page = await getMyAttendanceView(
      prisma,
      session.actor,
      { month },
      requestId,
    );
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    return (
      <ErrorState
        message={
          error instanceof Error ? error.message : "Unable to load attendance."
        }
        requestId={requestId}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">My attendance</h1>
        <p className="text-sm text-slate-600">
          Your marked days and whether they are paid and billed.
        </p>
      </div>

      <form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div>
          <label htmlFor="myAttendanceMonth" className="mb-1 block text-sm text-slate-700">
            Month
          </label>
          <input
            id="myAttendanceMonth"
            name="month"
            type="month"
            defaultValue={month}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
        >
          Show
        </button>
      </form>

      {page.data.length === 0 ? (
        <EmptyState
          title="No attendance marked"
          description="No attendance days were recorded for this month."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-3">Date</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Shift</th>
                <th className="px-3 py-3">Paid</th>
                <th className="px-3 py-3">Billed</th>
              </tr>
            </thead>
            <tbody>
              {page.data.map((day) => (
                <tr key={day.id} className="border-t border-slate-100">
                  <td className="px-3 py-3">{day.workDate}</td>
                  <td className="px-3 py-3 font-medium">{day.status}</td>
                  <td className="px-3 py-3">{day.isNightShift ? "Night" : "Day"}</td>
                  <td className="px-3 py-3">{day.paid ? "Yes" : "No"}</td>
                  <td className="px-3 py-3">{day.billed ? "Yes" : "No"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Link href="/me/timesheet" className="text-sm font-semibold text-indigo-700">
        Go to my timesheet
      </Link>
    </div>
  );
}
