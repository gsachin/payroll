import Link from "next/link";

import {
  LockPayRunForm,
  PayLineForm,
  ReversePayLineForm,
  VoidPayRunForm,
} from "@/components/web/PayrollForms";
import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { formatPaiseInr } from "@/server/domain/policy/rules";
import { DomainError } from "@/server/platform/errors";
import { getPayRunView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

export default async function PayRunPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { prisma, session, requestId } = await requirePageSession();
  let run;
  try {
    run = await getPayRunView(prisma, session.actor, id, requestId);
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    if (error instanceof DomainError && error.code === "NOT_FOUND") {
      return (
        <EmptyState
          title="Pay run not found"
          action={
            <Link href="/payroll" className="text-sm font-semibold text-indigo-700">
              Back to payroll
            </Link>
          }
        />
      );
    }
    return (
      <ErrorState
        message={error instanceof Error ? error.message : "Unable to load pay run."}
        requestId={requestId}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/payroll" className="text-sm font-semibold text-indigo-700">
          ← Back to payroll
        </Link>
        <h1 className="mt-2 text-2xl font-bold">
          Pay run {run.periodStart} → {run.periodEnd}
        </h1>
        <p className="text-sm text-slate-600">
          {run.status} · Policy {run.policyVersion} · {run.unmarkedDays} unmarked
          day(s) · Version {run.version}
        </p>
      </div>

      {run.status === "DRAFT" ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">Lock pay run</h2>
          <div className="mt-4">
            <LockPayRunForm
              runId={run.id}
              version={run.version}
              unmarkedDays={run.unmarkedDays}
            />
          </div>
        </section>
      ) : null}

      {run.status === "DRAFT" || run.status === "LOCKED" ? (
        <section className="rounded-xl border border-red-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-red-900">Void pay run</h2>
          <div className="mt-4">
            <VoidPayRunForm runId={run.id} version={run.version} />
          </div>
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Pay lines</h2>
        {run.lines.length === 0 ? (
          <EmptyState
            title="No pay lines"
            description="This run has no salary lines to pay."
          />
        ) : (
          <div className="space-y-4">
            {run.lines.map((line) => (
              <div
                key={line.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold">{line.name}</h3>
                    <p className="text-sm text-slate-600">
                      {line.payableDays} payable day(s) · {line.status} ·
                      Version {line.version}
                    </p>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
                    <div>
                      <dt className="text-slate-500">Gross</dt>
                      <dd className="font-semibold">
                        {formatPaiseInr(line.grossPaise)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Net</dt>
                      <dd className="font-semibold">
                        {formatPaiseInr(line.netPaise)}
                      </dd>
                    </div>
                  </dl>
                </div>
                {line.paidAt ? (
                  <p className="mt-2 text-sm text-slate-600">
                    Paid at {line.paidAt}
                    {line.bankLast4 ? ` · Bank ending ${line.bankLast4}` : ""}
                  </p>
                ) : null}
                {line.items.length > 0 ? (
                  <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Item</th>
                          <th className="px-3 py-2">Description</th>
                          <th className="px-3 py-2">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {line.items.map((item, index) => (
                          <tr key={index} className="border-t border-slate-100">
                            <td className="px-3 py-2">{item.kind}</td>
                            <td className="px-3 py-2">{item.description}</td>
                            <td className="px-3 py-2">
                              {formatPaiseInr(item.amountPaise)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
                {run.status === "LOCKED" && line.status === "PENDING" ? (
                  <div className="mt-4 border-t border-slate-100 pt-4">
                    <h4 className="mb-2 text-sm font-semibold">Mark paid</h4>
                    <PayLineForm
                      runId={run.id}
                      lineId={line.id}
                      version={line.version}
                    />
                  </div>
                ) : null}
                {line.status === "PAID" ? (
                  <div className="mt-4 border-t border-slate-100 pt-4">
                    <h4 className="mb-2 text-sm font-semibold">Reverse payment</h4>
                    <ReversePayLineForm
                      runId={run.id}
                      lineId={line.id}
                      version={line.version}
                    />
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
