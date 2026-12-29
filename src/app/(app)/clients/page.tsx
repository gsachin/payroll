import Link from "next/link";

import { UpdateClientForm } from "@/components/web/SetupForms";
import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import { listClientsView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

export default async function ClientsPage() {
  const { prisma, session, requestId } = await requirePageSession();
  const canManage =
    session.actor.role === "SUPER_ADMIN" || session.actor.role === "ADMIN";
  let clients;
  try {
    clients = await listClientsView(prisma, session.actor, {}, requestId);
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    return (
      <ErrorState
        message={error instanceof Error ? error.message : "Unable to load clients."}
        requestId={requestId}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Clients</h1>
          <p className="text-sm text-slate-600">Billing clients for your projects.</p>
        </div>
        {canManage ? (
          <Link
            href="/clients/new"
            className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            New client
          </Link>
        ) : null}
      </div>

      {clients.data.length === 0 ? (
        <EmptyState
          title="No clients yet"
          description="Create a client to associate with project sites and invoices."
        />
      ) : (
        <div className="space-y-4">
          {clients.data.map((client) => (
            <article
              key={client.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">{client.name}</h2>
                  <p className="text-sm text-slate-600">
                    {client.addressLine}, {client.city}, {client.state}{" "}
                    {client.pinCode} · {client.status}
                  </p>
                  <p className="text-xs text-slate-500">
                    {client.gstin ? `GSTIN ${client.gstin} · ` : ""}
                    Version {client.version}
                  </p>
                </div>
              </div>
              {canManage ? (
                <details className="mt-4 rounded-lg border border-slate-200 p-4">
                  <summary className="cursor-pointer text-sm font-semibold text-indigo-700">
                    Edit client
                  </summary>
                  <div className="mt-4">
                    <UpdateClientForm client={client} />
                  </div>
                </details>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
