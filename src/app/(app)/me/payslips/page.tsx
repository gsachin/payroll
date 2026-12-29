import Link from "next/link";

import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { formatPaiseInr } from "@/server/domain/policy/rules";
import { DomainError } from "@/server/platform/errors";
import { listMyPayslipsView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

export default async function MyPayslipsPage() {
  const { prisma, session, requestId } = await requirePageSession();
  let page;
  try {
    page = await listMyPayslipsView(
      prisma,
      session.actor,
      { limit: 100 },
      requestId,
    );
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    return (
      <ErrorState
        message={error instanceof Error ? error.message : "Unable to load payslips."}
        requestId={requestId}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">My payslips</h1>
        <p className="text-sm text-slate-600">
          Payslips from locked and paid pay runs.
        </p>
      </div>

      {page.data.length === 0 ? (
        <EmptyState
          title="No payslips yet"
          description="Your payslips appear once a pay run is locked."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-3">Payable days</th>
                <th className="px-3 py-3">Gross</th>
                <th className="px-3 py-3">Net</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Paid at</th>
                <th className="px-3 py-3" />
              </tr>
            </thead>
            <tbody>
              {page.data.map((line) => (
                <tr key={line.id} className="border-t border-slate-100">
                  <td className="px-3 py-3">{line.payableDays}</td>
                  <td className="px-3 py-3">{formatPaiseInr(line.grossPaise)}</td>
                  <td className="px-3 py-3 font-semibold">
                    {formatPaiseInr(line.netPaise)}
                  </td>
                  <td className="px-3 py-3">{line.status}</td>
                  <td className="px-3 py-3">{line.paidAt ?? "-"}</td>
                  <td className="px-3 py-3 text-right">
                    <Link
                      href={`/me/payslips/${line.id}`}
                      className="font-semibold text-indigo-700 hover:underline"
                    >
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
