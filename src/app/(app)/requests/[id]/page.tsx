import Link from "next/link";

import {
  CancelRequestForm,
  DecideRequestForm,
  RequestMessageForm,
} from "@/components/web/RequestsForms";
import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import { getRequestView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

function detailEntries(
  details: Record<string, unknown>,
): { label: string; value: string }[] {
  return Object.entries(details).map(([key, value]) => ({
    label: key,
    value:
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
        ? String(value)
        : JSON.stringify(value),
  }));
}

export default async function RequestDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { prisma, session, requestId } = await requirePageSession();
  let request;
  try {
    request = await getRequestView(prisma, session.actor, id, requestId);
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    if (error instanceof DomainError && error.code === "NOT_FOUND") {
      return (
        <EmptyState
          title="Request not found"
          action={
            <Link
              href="/requests"
              className="text-sm font-semibold text-indigo-700"
            >
              Back to requests
            </Link>
          }
        />
      );
    }
    return (
      <ErrorState
        message={
          error instanceof Error ? error.message : "Unable to load request."
        }
        requestId={requestId}
      />
    );
  }

  const canDecide =
    session.actor.role === "SUPER_ADMIN" ||
    session.actor.role === "ADMIN" ||
    session.actor.role === "SUPERVISOR";
  const canCancel =
    request.status === "WAITING" ||
    request.status === "RETURNED" ||
    (request.type === "LEAVE" && request.status === "APPROVED");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{request.summary}</h1>
          <p className="text-sm text-slate-600">
            {request.type} · {request.status} · Version {request.version}
          </p>
        </div>
        <Link href="/requests" className="text-sm font-semibold text-indigo-700">
          Back to requests
        </Link>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Details</h2>
        {detailEntries(request.details).length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">No extra details.</p>
        ) : (
          <dl className="mt-3 grid gap-3 text-sm md:grid-cols-2">
            {detailEntries(request.details).map((entry) => (
              <div key={entry.label}>
                <dt className="text-slate-500">{entry.label}</dt>
                <dd className="break-words font-medium">{entry.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Conversation</h2>
        {request.messages.length === 0 ? (
          <EmptyState
            title="No messages yet"
            description="Add a comment to discuss this request."
          />
        ) : (
          <div className="space-y-3">
            {request.messages.map((message) => (
              <article
                key={message.id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-slate-700">
                    {message.authorName}
                  </span>
                  <span>{message.createdAt}</span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm">
                  {message.body}
                </p>
              </article>
            ))}
          </div>
        )}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <RequestMessageForm requestId={request.id} />
        </div>
      </section>

      {canDecide && request.status === "WAITING" ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">Decision</h2>
          <div className="mt-4">
            <DecideRequestForm
              requestId={request.id}
              version={request.version}
            />
          </div>
        </section>
      ) : null}

      {canCancel ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">Cancel request</h2>
          <div className="mt-4">
            <CancelRequestForm
              requestId={request.id}
              version={request.version}
            />
          </div>
        </section>
      ) : null}
    </div>
  );
}
