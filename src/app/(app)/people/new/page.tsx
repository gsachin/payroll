import Link from "next/link";

import { CreatePersonForm } from "@/components/web/PeopleForms";
import { DeniedState } from "@/components/web/states";
import { requirePageSession } from "@/server/web/page-context";

export default async function NewPersonPage() {
  const { session } = await requirePageSession();
  const canManage =
    session.actor.role === "SUPER_ADMIN" || session.actor.role === "ADMIN";
  if (!canManage) {
    return <DeniedState message="Only administrators can create people." />;
  }
  return (
    <div className="space-y-6">
      <div>
        <Link href="/people" className="text-sm font-semibold text-indigo-700">
          ← Back to people
        </Link>
        <h1 className="mt-2 text-2xl font-bold">New person</h1>
      </div>
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <CreatePersonForm />
      </section>
    </div>
  );
}
