import Link from "next/link";

import { CreateProjectForm } from "@/components/web/SetupForms";
import { DeniedState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import { listClientsView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

export default async function NewProjectPage() {
  const { prisma, session, requestId } = await requirePageSession();
  const canManage =
    session.actor.role === "SUPER_ADMIN" || session.actor.role === "ADMIN";
  if (!canManage) {
    return <DeniedState message="Only administrators can create projects." />;
  }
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
      <div>
        <Link href="/projects" className="text-sm font-semibold text-indigo-700">
          ← Back to projects
        </Link>
        <h1 className="mt-2 text-2xl font-bold">New project</h1>
      </div>
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <CreateProjectForm
          clients={clients.data.map((client) => ({
            id: client.id,
            label: client.name,
          }))}
        />
      </section>
    </div>
  );
}
