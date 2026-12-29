import Link from "next/link";

import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import { listRequestsView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

function firstValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function RequestsPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string | string[];
    type?: string | string[];
  }>;
}) {
  const { prisma, session, requestId } = await requirePageSession();
  const params = await searchParams;
  const status = firstValue(params.status);
  const type = firstValue(params.type);
  let page;
  try {
    page = await listRequestsView(
      prisma,
      session.actor,
      {
        limit: 100,
        ...(status ? { status } : {}),
        ...(type ? { type } : {}),
      },
      requestId,
    );
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    return (
      <ErrorState
        message={
          error instanceof Error ? error.message : "Unable to load requests."
        }
        requestId={requestId}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Requests and approvals</h1>
          <p className="text-sm text-slate-600">
            Leave, expenses, payroll queries and profile change requests.
          </p>
        </div>
        <Link
          href="/requests/new"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          New request
        </Link>
      </div>

      <form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div>
          <label
            htmlFor="requestStatusFilter"
            className="mb-1 block text-sm text-slate-700"
          >
            Status
          </label>
          <select
            id="requestStatusFilter"
            name="status"
            defaultValue={status ?? ""}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">All statuses</option>
            <option value="WAITING">Waiting</option>
            <option value="APPROVED">Approved</option>
            <option value="RETURNED">Returned</option>
            <option value="REJECTED">Rejected</option>
            <option value="ANSWERED">Answered</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>
        <div>
          <label
            htmlFor="requestTypeFilter"
            className="mb-1 block text-sm text-slate-700"
          >
            Type
          </label>
          <select
            id="requestTypeFilter"
            name="type"
            defaultValue={type ?? ""}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">All types</option>
            <option value="LEAVE">Leave</option>
            <option value="EXPENSE">Expense</option>
            <option value="PAY_QUERY">Pay query</option>
            <option value="ASK_PAYROLL_ADMIN">Ask payroll admin</option>
            <option value="PROFILE_CHANGE">Profile change</option>
          </select>
        </div>
        <button
          type="submit"
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
        >
          Filter
        </button>
      </form>

      {page.data.length === 0 ? (
        <EmptyState
          title="No requests"
          description="Requests visible to your role will appear here."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-3">Type</th>
                <th className="px-3 py-3">Summary</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Messages</th>
                <th className="px-3 py-3">Open</th>
              </tr>
            </thead>
            <tbody>
              {page.data.map((request) => (
                <tr key={request.id} className="border-t border-slate-100">
                  <td className="px-3 py-3">{request.type}</td>
                  <td className="px-3 py-3">{request.summary}</td>
                  <td className="px-3 py-3">{request.status}</td>
                  <td className="px-3 py-3">{request.messages.length}</td>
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
    </div>
  );
}
