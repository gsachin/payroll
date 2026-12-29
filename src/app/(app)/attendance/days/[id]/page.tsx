import Link from "next/link";

import { CorrectDayForm } from "@/components/web/AttendanceForms";
import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import { getAttendanceDayView, getDayHistoryView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

export default async function AttendanceDayPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { prisma, session, requestId } = await requirePageSession();
  let day;
  let history;
  try {
    day = await getAttendanceDayView(prisma, session.actor, id, requestId);
    history = await getDayHistoryView(
      prisma,
      session.actor,
      id,
      {},
      requestId,
    );
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    if (error instanceof DomainError && error.code === "NOT_FOUND") {
      return (
        <EmptyState
          title="Attendance day not found"
          action={
            <Link href="/attendance" className="text-sm font-semibold text-indigo-700">
              Back to attendance
            </Link>
          }
        />
      );
    }
    return (
      <ErrorState
        message={
          error instanceof Error ? error.message : "Unable to load attendance day."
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
        <h1 className="mt-2 text-2xl font-bold">Correct attendance day</h1>
        <p className="text-sm text-slate-600">
          {day.workDate} · {day.status} · Version {day.version}
        </p>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Day details</h2>
        <dl className="mt-4 grid gap-3 text-sm md:grid-cols-2">
          <div>
            <dt className="text-slate-500">Placement</dt>
            <dd className="font-mono text-xs">{day.placementId}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Employee</dt>
            <dd className="font-mono text-xs">{day.employeeId}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Status</dt>
            <dd>{day.status}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Night shift</dt>
            <dd>{day.isNightShift ? "Yes" : "No"}</dd>
          </div>
        </dl>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Correction</h2>
        <div className="mt-4">
          <CorrectDayForm day={day} />
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Change history</h2>
        {history.data.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title="No corrections yet"
              description="Every correction will appear here with its reason and values."
            />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Actor</th>
                  <th className="px-3 py-2">Reason</th>
                  <th className="px-3 py-2">Before</th>
                  <th className="px-3 py-2">After</th>
                </tr>
              </thead>
              <tbody>
                {history.data.map((change, index) => (
                  <tr key={index} className="border-t border-slate-100">
                    <td className="px-3 py-2">{change.actorName}</td>
                    <td className="px-3 py-2">{change.reason}</td>
                    <td className="px-3 py-2 font-mono text-xs">
                      {JSON.stringify(change.oldValues)}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">
                      {JSON.stringify(change.newValues)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
