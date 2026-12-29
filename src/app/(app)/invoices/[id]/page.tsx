import Link from "next/link";

import {
  CreateCreditNoteForm,
  RecordPaymentForm,
  ReversePaymentForm,
  VoidInvoiceForm,
} from "@/components/web/BillingForms";
import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { formatPaiseInr } from "@/server/domain/policy/rules";
import { DomainError } from "@/server/platform/errors";
import { getInvoiceView, listPaymentsView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

export default async function InvoiceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { prisma, session, requestId } = await requirePageSession();
  const canManage =
    session.actor.role === "SUPER_ADMIN" || session.actor.role === "ADMIN";
  const canRecordPayment =
    canManage || session.actor.role === "SUPERVISOR";

  let invoice;
  let payments;
  try {
    [invoice, payments] = await Promise.all([
      getInvoiceView(prisma, session.actor, id, requestId),
      listPaymentsView(prisma, session.actor, id, { limit: 200 }, requestId),
    ]);
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    if (error instanceof DomainError && error.code === "NOT_FOUND") {
      return (
        <EmptyState
          title="Invoice not found"
          action={
            <Link
              href="/invoices"
              className="text-sm font-semibold text-indigo-700"
            >
              Back to invoices
            </Link>
          }
        />
      );
    }
    return (
      <ErrorState
        message={
          error instanceof Error ? error.message : "Unable to load invoice."
        }
        requestId={requestId}
      />
    );
  }

  const creditLines = invoice.lines.flatMap((line) =>
    line.id
      ? [
          {
            id: line.id,
            label: `${line.workDate} · ${line.kind} · ${formatPaiseInr(
              line.lineTotalPaise,
            )}`,
          },
        ]
      : [],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{invoice.invoiceNumber}</h1>
          <p className="text-sm text-slate-600">
            {invoice.periodStart} to {invoice.periodEnd} · {invoice.status}
            {invoice.isOverdue ? " · Overdue" : ""}
          </p>
        </div>
        <Link href="/invoices" className="text-sm font-semibold text-indigo-700">
          Back to invoices
        </Link>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <dl className="grid gap-3 text-sm md:grid-cols-3">
          <div>
            <dt className="text-slate-500">Kind</dt>
            <dd>{invoice.kind}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Issued on</dt>
            <dd>{invoice.issuedOn}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Due date</dt>
            <dd>{invoice.dueDate}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Subtotal</dt>
            <dd>{formatPaiseInr(invoice.subtotalPaise)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Tax</dt>
            <dd>
              CGST {formatPaiseInr(invoice.cgstPaise)} · SGST{" "}
              {formatPaiseInr(invoice.sgstPaise)} · IGST{" "}
              {formatPaiseInr(invoice.igstPaise)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Total</dt>
            <dd className="font-semibold">
              {formatPaiseInr(invoice.totalPaise)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Outstanding</dt>
            <dd className="font-semibold">
              {formatPaiseInr(invoice.outstandingPaise)}
            </dd>
          </div>
          {invoice.voidReason ? (
            <div>
              <dt className="text-slate-500">Void reason</dt>
              <dd>{invoice.voidReason}</dd>
            </div>
          ) : null}
        </dl>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Invoice lines</h2>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-3">Date</th>
                <th className="px-3 py-3">Employee</th>
                <th className="px-3 py-3">Kind</th>
                <th className="px-3 py-3">Day fraction</th>
                <th className="px-3 py-3">Line total</th>
              </tr>
            </thead>
            <tbody>
              {invoice.lines.map((line, index) => (
                <tr
                  key={line.id ?? `${line.workDate}-${index}`}
                  className="border-t border-slate-100"
                >
                  <td className="px-3 py-3">{line.workDate}</td>
                  <td className="px-3 py-3">{line.name}</td>
                  <td className="px-3 py-3">{line.kind}</td>
                  <td className="px-3 py-3">{line.dayFraction}</td>
                  <td className="px-3 py-3">
                    {formatPaiseInr(line.lineTotalPaise)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Payments and reversals</h2>
        {payments.data.length === 0 ? (
          <EmptyState
            title="No payments recorded"
            description="Payments and reversals for this invoice will appear here."
          />
        ) : (
          <div className="space-y-4">
            {payments.data.map((entry) => (
              <article
                key={entry.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
                  <div>
                    <p className="font-semibold">
                      {entry.entryType === "REVERSAL"
                        ? "Reversal"
                        : "Payment"}{" "}
                      · {formatPaiseInr(entry.amountPaise)}
                    </p>
                    <p className="text-slate-600">
                      {entry.receivedOn} · {entry.method}
                      {entry.reference ? ` · ${entry.reference}` : ""}
                    </p>
                  </div>
                </div>
                {canManage && entry.entryType === "PAYMENT" ? (
                  <details className="mt-4 rounded-lg border border-slate-200 p-4">
                    <summary className="cursor-pointer text-sm font-semibold text-indigo-700">
                      Reverse payment
                    </summary>
                    <div className="mt-4">
                      <ReversePaymentForm
                        invoiceId={invoice.id ?? id}
                        paymentId={entry.id}
                      />
                    </div>
                  </details>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>

      {canRecordPayment && invoice.status !== "VOID" ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">Record payment</h2>
          <div className="mt-4">
            <RecordPaymentForm invoiceId={invoice.id ?? id} />
          </div>
        </section>
      ) : null}

      {canManage && invoice.status !== "VOID" && creditLines.length > 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">Credit note</h2>
          <div className="mt-4">
            <CreateCreditNoteForm
              invoiceId={invoice.id ?? id}
              lines={creditLines}
            />
          </div>
        </section>
      ) : null}

      {canManage && invoice.status !== "VOID" ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">Void invoice</h2>
          <p className="mt-1 text-sm text-slate-600">
            Invoices with payments or credit notes must have them reversed
            before the invoice can be voided.
          </p>
          <div className="mt-4">
            <VoidInvoiceForm
              invoiceId={invoice.id ?? id}
              version={invoice.version ?? 1}
            />
          </div>
        </section>
      ) : null}
    </div>
  );
}
