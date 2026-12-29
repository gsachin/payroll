import Link from "next/link";

import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { formatPaiseInr } from "@/server/domain/policy/rules";
import { DomainError } from "@/server/platform/errors";
import { getMyPayslipView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

export default async function MyPayslipPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { prisma, session, requestId } = await requirePageSession();
  let payslip;
  try {
    payslip = await getMyPayslipView(prisma, session.actor, id, requestId);
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    if (error instanceof DomainError && error.code === "NOT_FOUND") {
      return (
        <EmptyState
          title="Payslip not found"
          action={
            <Link href="/me/payslips" className="text-sm font-semibold text-indigo-700">
              Back to payslips
            </Link>
          }
        />
      );
    }
    return (
      <ErrorState
        message={error instanceof Error ? error.message : "Unable to load payslip."}
        requestId={requestId}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/me/payslips" className="text-sm font-semibold text-indigo-700">
          ← Back to payslips
        </Link>
        <h1 className="mt-2 text-2xl font-bold">Payslip</h1>
        <p className="text-sm text-slate-600">
          {payslip.name} · {payslip.status} · {payslip.payableDays} payable day(s)
        </p>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <dl className="grid gap-4 text-sm md:grid-cols-3">
          <div>
            <dt className="text-slate-500">Gross</dt>
            <dd className="text-lg font-semibold">
              {formatPaiseInr(payslip.grossPaise)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Net</dt>
            <dd className="text-lg font-semibold">
              {formatPaiseInr(payslip.netPaise)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Paid at</dt>
            <dd>{payslip.paidAt ?? "-"}</dd>
          </div>
        </dl>
        {payslip.payslipFileId ? (
          <p className="mt-4 text-sm text-slate-600">
            Payslip file: <span className="font-mono">{payslip.payslipFileId}</span>
          </p>
        ) : null}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Earnings and deductions</h2>
        {payslip.items.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title="No line items"
              description="This payslip has no itemised earnings or deductions."
            />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Kind</th>
                  <th className="px-3 py-2">Description</th>
                  <th className="px-3 py-2">Work date</th>
                  <th className="px-3 py-2">Amount</th>
                </tr>
              </thead>
              <tbody>
                {payslip.items.map((item, index) => (
                  <tr key={index} className="border-t border-slate-100">
                    <td className="px-3 py-2">{item.kind}</td>
                    <td className="px-3 py-2">{item.description}</td>
                    <td className="px-3 py-2">{item.workDate ?? "-"}</td>
                    <td className="px-3 py-2">
                      {formatPaiseInr(item.amountPaise)}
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
