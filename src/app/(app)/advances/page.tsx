import Link from "next/link";

import {
  AdjustAdvanceForm,
  CreateRecoveryForm,
  GiveAdvanceForm,
} from "@/components/web/AdvanceForms";
import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { formatPaiseInr } from "@/server/domain/policy/rules";
import { DomainError } from "@/server/platform/errors";
import {
  listAdvancesView,
  listPeopleView,
  listRecoveriesView,
} from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

export default async function AdvancesPage() {
  const { prisma, session, requestId } = await requirePageSession();
  const canManage =
    session.actor.role === "SUPER_ADMIN" || session.actor.role === "ADMIN";
  if (!canManage) {
    return <DeniedState />;
  }

  let advances;
  let recoveries;
  let employees: { id: string; name: string }[];
  try {
    const [advancePage, recoveryPage, peoplePage] = await Promise.all([
      listAdvancesView(prisma, session.actor, { limit: 100 }, requestId),
      listRecoveriesView(prisma, session.actor, { limit: 100 }, requestId),
      listPeopleView(prisma, session.actor, { limit: 200 }, requestId),
    ]);
    advances = advancePage;
    recoveries = recoveryPage;
    employees = peoplePage.data.map((person) => ({
      id: person.id,
      name: `${person.fullName} (${person.role})`,
    }));
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    return (
      <ErrorState
        message={error instanceof Error ? error.message : "Unable to load advances."}
        requestId={requestId}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Advances and recoveries</h1>
          <p className="text-sm text-slate-600">
            Issue advances, adjust balances and record approved recoveries.
          </p>
        </div>
        <Link href="/payroll" className="text-sm font-semibold text-indigo-700">
          Back to payroll
        </Link>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Give advance</h2>
        {employees.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title="No people available"
              description="Add people before issuing an advance."
            />
          </div>
        ) : (
          <div className="mt-4">
            <GiveAdvanceForm employees={employees} />
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Advances</h2>
        {advances.data.length === 0 ? (
          <EmptyState
            title="No advances"
            description="Advances issued to employees will appear here."
          />
        ) : (
          <div className="space-y-4">
            {advances.data.map((advance) => (
              <div
                key={advance.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold">Advance {advance.givenOn}</h3>
                    <p className="font-mono text-xs text-slate-500">
                      Employee {advance.employeeId}
                    </p>
                  </div>
                  <dl className="grid grid-cols-3 gap-x-6 gap-y-1 text-sm">
                    <div>
                      <dt className="text-slate-500">Given</dt>
                      <dd>{formatPaiseInr(advance.givenPaise)}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Repaid</dt>
                      <dd>{formatPaiseInr(advance.repaidPaise)}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Outstanding</dt>
                      <dd className="font-semibold">
                        {formatPaiseInr(advance.outstandingPaise)}
                      </dd>
                    </div>
                  </dl>
                </div>
                <div className="mt-4 border-t border-slate-100 pt-4">
                  <AdjustAdvanceForm advanceId={advance.id} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Create recovery</h2>
        {employees.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title="No people available"
              description="Add people before creating a recovery."
            />
          </div>
        ) : (
          <div className="mt-4">
            <CreateRecoveryForm employees={employees} />
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Recoveries</h2>
        {recoveries.data.length === 0 ? (
          <EmptyState
            title="No recoveries"
            description="Approved expense recoveries will appear here."
          />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-3">Employee</th>
                  <th className="px-3 py-3">Category</th>
                  <th className="px-3 py-3">Amount</th>
                  <th className="px-3 py-3">Effective date</th>
                  <th className="px-3 py-3">Reason</th>
                  <th className="px-3 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {recoveries.data.map((recovery) => (
                  <tr key={recovery.id} className="border-t border-slate-100">
                    <td className="px-3 py-3 font-mono text-xs">
                      {recovery.employeeId}
                    </td>
                    <td className="px-3 py-3">{recovery.category}</td>
                    <td className="px-3 py-3">
                      {formatPaiseInr(recovery.amountPaise)}
                    </td>
                    <td className="px-3 py-3">{recovery.effectiveDate}</td>
                    <td className="px-3 py-3">{recovery.reason}</td>
                    <td className="px-3 py-3">{recovery.status}</td>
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
