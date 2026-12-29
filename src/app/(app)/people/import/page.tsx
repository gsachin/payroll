import Link from "next/link";

import { ImportForm } from "@/components/web/ImportForm";
import { DeniedState } from "@/components/web/states";
import { requirePageSession } from "@/server/web/page-context";

export default async function ImportPeoplePage() {
  const { session } = await requirePageSession();
  const canManage =
    session.actor.role === "SUPER_ADMIN" || session.actor.role === "ADMIN";
  if (!canManage) {
    return (
      <DeniedState message="Only administrators can import people." />
    );
  }
  return (
    <div className="space-y-6">
      <div>
        <Link href="/people" className="text-sm font-semibold text-indigo-700">
          ← Back to people
        </Link>
        <h1 className="mt-2 text-2xl font-bold">Import people</h1>
        <p className="mt-1 text-sm text-slate-600">
          Upload a spreadsheet, review the preview, then commit the valid rows.
        </p>
      </div>
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <ImportForm />
      </section>
    </div>
  );
}
