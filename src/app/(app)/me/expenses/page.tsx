import Link from "next/link";

import { SubmitExpenseForm } from "@/components/web/RequestsForms";
import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import { listRequestsView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

export default async function MyExpensesPage() {
  const { prisma, session, requestId } = await requirePageSession();
  let page;
  try {
    page = await listRequestsView(
      prisma,
      session.actor,
      { type: "EXPENSE", limit: 100 },
      requestId,
    );
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    return (
      <ErrorState
        message={
          error instanceof Error ? error.message : "Unable to load expenses."
        }
        requestId={requestId}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">My expenses</h1>
          <p className="text-sm text-slate-600">
            Upload receipts and submit expense claims.
          </p>
        </div>
        <Link href="/requests" className="text-sm font-semibold text-indigo-700">
          My requests
        </Link>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Submit expense</h2>
        <div className="mt-4">
          <SubmitExpenseForm />
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Expense claims</h2>
        {page.data.length === 0 ? (
          <EmptyState
            title="No expense claims"
            description="Submitted expense claims will appear here."
          />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-3">Summary</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Open</th>
                </tr>
              </thead>
              <tbody>
                {page.data.map((request) => (
                  <tr key={request.id} className="border-t border-slate-100">
                    <td className="px-3 py-3">{request.summary}</td>
                    <td className="px-3 py-3">{request.status}</td>
                    <td className="px-3 py-3">
                      <Link
                        href={`/requests/${request.id}`}
                        className="font-semibold text-indigo-700"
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
      </section>
    </div>
  );
}
