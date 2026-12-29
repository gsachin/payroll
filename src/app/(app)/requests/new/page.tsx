import Link from "next/link";

import { CreateQueryRequestForm } from "@/components/web/RequestsForms";
import { DeniedState } from "@/components/web/states";
import { requirePageSession } from "@/server/web/page-context";

export default async function NewRequestPage() {
  const { session } = await requirePageSession();
  const canCreate = session.actor.role !== "VIEWER";
  if (!canCreate) {
    return <DeniedState message="Viewers cannot create requests." />;
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">New request</h1>
          <p className="text-sm text-slate-600">
            Raise a payroll query or choose a self-service request.
          </p>
        </div>
        <Link href="/requests" className="text-sm font-semibold text-indigo-700">
          Back to requests
        </Link>
      </div>

      <section className="grid gap-3 md:grid-cols-3">
        <Link
          href="/me/leave"
          className="rounded-xl border border-slate-200 bg-white p-4 text-sm font-semibold text-indigo-700 shadow-sm hover:border-indigo-300"
        >
          Leave request
        </Link>
        <Link
          href="/me/expenses"
          className="rounded-xl border border-slate-200 bg-white p-4 text-sm font-semibold text-indigo-700 shadow-sm hover:border-indigo-300"
        >
          Expense claim
        </Link>
        <Link
          href="/me/profile"
          className="rounded-xl border border-slate-200 bg-white p-4 text-sm font-semibold text-indigo-700 shadow-sm hover:border-indigo-300"
        >
          Profile change
        </Link>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Pay query</h2>
        <p className="mt-1 text-sm text-slate-600">
          Ask the payroll team about your salary, tax or deductions.
        </p>
        <div className="mt-4">
          <CreateQueryRequestForm requestType="PAY_QUERY" title="Submit pay query" />
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Ask payroll admin</h2>
        <p className="mt-1 text-sm text-slate-600">
          Send a question directly to the payroll administrators.
        </p>
        <div className="mt-4">
          <CreateQueryRequestForm
            requestType="ASK_PAYROLL_ADMIN"
            title="Ask payroll admin"
          />
        </div>
      </section>
    </div>
  );
}
