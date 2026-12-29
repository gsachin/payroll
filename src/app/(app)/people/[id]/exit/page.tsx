import Link from "next/link";

import {
  ExitPersonForm,
  FinaliseSettlementForm,
  PaySettlementForm,
} from "@/components/web/SettlementForms";
import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { formatPaiseInr } from "@/server/domain/policy/rules";
import { DomainError } from "@/server/platform/errors";
import { getPersonView, getSettlementView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

function firstValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function ExitPersonPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ settlementId?: string | string[] }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const settlementId = firstValue(query.settlementId);
  const { prisma, session, requestId } = await requirePageSession();
  if (
    session.actor.role !== "SUPER_ADMIN" &&
    session.actor.role !== "ADMIN"
  ) {
    return <DeniedState />;
  }

  let person;
  let settlement = null;
  let settlementMissing = false;
  try {
    person = await getPersonView(prisma, session.actor, id, requestId);
    if (settlementId && settlementId.length > 0) {
      try {
        settlement = await getSettlementView(
          prisma,
          session.actor,
          settlementId,
          requestId,
        );
      } catch (error) {
        if (error instanceof DomainError && error.code === "NOT_FOUND") {
          settlementMissing = true;
        } else {
          throw error;
        }
      }
    }
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    if (error instanceof DomainError && error.code === "NOT_FOUND") {
      return (
        <EmptyState
          title="Person not found"
          action={
            <Link href="/people" className="text-sm font-semibold text-indigo-700">
              Back to people
            </Link>
          }
        />
      );
    }
    return (
      <ErrorState
        message={
          error instanceof Error ? error.message : "Unable to load exit details."
        }
        requestId={requestId}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/people/${person.id}`}
          className="text-sm font-semibold text-indigo-700"
        >
          ← Back to {person.fullName}
        </Link>
        <h1 className="mt-2 text-2xl font-bold">Exit and final settlement</h1>
        <p className="text-sm text-slate-600">
          {person.fullName} · {person.role} ·{" "}
          {person.exitedOn ? `Exited on ${person.exitedOn}` : "Active"}
        </p>
      </div>

      {settlementMissing ? (
        <EmptyState
          title="Settlement not found"
          description="The settlement id does not match a visible settlement."
        />
      ) : null}

      {!person.exitedOn ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">Record exit</h2>
          <div className="mt-4">
            <ExitPersonForm personId={person.id} />
          </div>
        </section>
      ) : null}

      {settlement ? (
        <>
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Settlement</h2>
                <p className="text-sm text-slate-600">
                  Last working date {settlement.lastWorkingDate} ·{" "}
                  {settlement.status} · Version {settlement.version}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs uppercase text-slate-500">Net payable</p>
                <p className="text-xl font-bold">
                  {formatPaiseInr(settlement.netPaise)}
                </p>
              </div>
            </div>
            {settlement.items.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  title="No settlement items"
                  description="No payable or recoverable items were found for this exit."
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
                    {settlement.items.map((item, index) => (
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

          {settlement.status === "PENDING" ? (
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold">Finalise settlement</h2>
              <div className="mt-4">
                <FinaliseSettlementForm
                  settlementId={settlement.id}
                  personId={person.id}
                  version={settlement.version}
                />
              </div>
            </section>
          ) : null}

          {settlement.status === "FINALISED" ? (
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold">Pay settlement</h2>
              <div className="mt-4">
                <PaySettlementForm
                  settlementId={settlement.id}
                  personId={person.id}
                  version={settlement.version}
                />
              </div>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
