import Link from "next/link";

import { CreateClientForm } from "@/components/web/SetupForms";
import { DeniedState } from "@/components/web/states";
import { requirePageSession } from "@/server/web/page-context";

export default async function NewClientPage() {
  const { session } = await requirePageSession();
  const canManage =
    session.actor.role === "SUPER_ADMIN" || session.actor.role === "ADMIN";
  if (!canManage) {
    return <DeniedState message="Only administrators can create clients." />;
  }
  return (
    <div className="space-y-6">
      <div>
        <Link href="/clients" className="text-sm font-semibold text-indigo-700">
          ← Back to clients
        </Link>
        <h1 className="mt-2 text-2xl font-bold">New client</h1>
      </div>
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <CreateClientForm />
      </section>
    </div>
  );
}
