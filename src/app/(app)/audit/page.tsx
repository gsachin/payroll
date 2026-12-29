import Link from "next/link";

import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import { listAuditLogView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

function firstValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{
    cursor?: string | string[];
    limit?: string | string[];
  }>;
}) {
  const { prisma, session, requestId } = await requirePageSession();
  const params = await searchParams;
  const cursor = firstValue(params.cursor);
  const limit = firstValue(params.limit);
  let page;
  try {
    page = await listAuditLogView(
      prisma,
      session.actor,
      {
        ...(limit ? { limit } : {}),
        ...(cursor ? { cursor } : {}),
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
          error instanceof Error ? error.message : "Unable to load audit log."
        }
        requestId={requestId}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Audit log</h1>
        <p className="text-sm text-slate-600">
          Security and business actions recorded for your organization.
        </p>
      </div>

      <form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div>
          <label
            htmlFor="auditLimit"
            className="mb-1 block text-sm text-slate-700"
          >
            Page size
          </label>
          <input
            id="auditLimit"
            name="limit"
            type="number"
            min={1}
            max={200}
            defaultValue={limit ?? "50"}
            className="w-28 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
        >
          Apply
        </button>
      </form>

      {page.data.length === 0 ? (
        <EmptyState
          title="No audit entries"
          description="Audit entries will appear here as actions are performed."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-3">Action</th>
                <th className="px-3 py-3">Actor</th>
                <th className="px-3 py-3">Result</th>
                <th className="px-3 py-3">Created at</th>
              </tr>
            </thead>
            <tbody>
              {page.data.map((entry, index) => (
                <tr
                  key={`${entry.createdAt}-${entry.action}-${index}`}
                  className="border-t border-slate-100"
                >
                  <td className="px-3 py-3 font-medium">{entry.action}</td>
                  <td className="px-3 py-3 font-mono text-xs">
                    {entry.actorId ?? "system"}
                  </td>
                  <td className="px-3 py-3">{entry.result}</td>
                  <td className="px-3 py-3">{entry.createdAt}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {page.meta.nextCursor ? (
        <Link
          href={`/audit?limit=${encodeURIComponent(
            limit ?? "50",
          )}&cursor=${encodeURIComponent(page.meta.nextCursor)}`}
          className="text-sm font-semibold text-indigo-700"
        >
          Next page
        </Link>
      ) : null}
    </div>
  );
}
