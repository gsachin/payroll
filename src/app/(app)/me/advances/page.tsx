import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { formatPaiseInr } from "@/server/domain/policy/rules";
import { DomainError } from "@/server/platform/errors";
import { listMyAdvancesView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

export default async function MyAdvancesPage() {
  const { prisma, session, requestId } = await requirePageSession();
  let page;
  try {
    page = await listMyAdvancesView(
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
        message={error instanceof Error ? error.message : "Unable to load advances."}
        requestId={requestId}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">My advances</h1>
        <p className="text-sm text-slate-600">
          Advances issued to you, what has been repaid, and what remains.
        </p>
      </div>

      {page.data.length === 0 ? (
        <EmptyState
          title="No advances"
          description="You have no advances on record."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-3">Given on</th>
                <th className="px-3 py-3">Given</th>
                <th className="px-3 py-3">Repaid</th>
                <th className="px-3 py-3">Outstanding</th>
              </tr>
            </thead>
            <tbody>
              {page.data.map((advance) => (
                <tr key={advance.id} className="border-t border-slate-100">
                  <td className="px-3 py-3">{advance.givenOn}</td>
                  <td className="px-3 py-3">{formatPaiseInr(advance.givenPaise)}</td>
                  <td className="px-3 py-3">{formatPaiseInr(advance.repaidPaise)}</td>
                  <td className="px-3 py-3 font-semibold">
                    {formatPaiseInr(advance.outstandingPaise)}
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
