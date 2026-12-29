import Link from "next/link";

import { CreateLeaveRequestForm } from "@/components/web/RequestsForms";
import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import {
  getLeaveBalancesView,
  listLeaveTypesView,
} from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

export default async function MyLeavePage() {
  const { prisma, session, requestId } = await requirePageSession();
  let balances;
  let leaveTypes;
  try {
    [balances, leaveTypes] = await Promise.all([
      getLeaveBalancesView(prisma, session.actor, { limit: 200 }, requestId),
      listLeaveTypesView(prisma, session.actor, { limit: 200 }, requestId),
    ]);
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    return (
      <ErrorState
        message={
          error instanceof Error
            ? error.message
            : "Unable to load leave balances."
        }
        requestId={requestId}
      />
    );
  }

  const activeTypes = leaveTypes.data.filter((leaveType) => leaveType.active);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">My leave</h1>
          <p className="text-sm text-slate-600">
            Leave balances and leave requests.
          </p>
        </div>
        <Link href="/requests" className="text-sm font-semibold text-indigo-700">
          My requests
        </Link>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Balances</h2>
        {balances.data.length === 0 ? (
          <EmptyState
            title="No leave balances"
            description="Active leave types will appear here once configured."
          />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-3">Leave type</th>
                  <th className="px-3 py-3">Balance (days)</th>
                </tr>
              </thead>
              <tbody>
                {balances.data.map((balance) => (
                  <tr
                    key={balance.leaveTypeId}
                    className="border-t border-slate-100"
                  >
                    <td className="px-3 py-3 font-medium">{balance.name}</td>
                    <td className="px-3 py-3">{balance.balanceDays}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Request leave</h2>
        {activeTypes.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title="No active leave types"
              description="An administrator must create a leave type before you can request leave."
            />
          </div>
        ) : (
          <div className="mt-4">
            <CreateLeaveRequestForm
              leaveTypes={activeTypes.map((leaveType) => ({
                id: leaveType.id,
                name: leaveType.name,
              }))}
            />
          </div>
        )}
      </section>
    </div>
  );
}
