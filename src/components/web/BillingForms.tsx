"use client";

import Link from "next/link";
import { useActionState } from "react";

import {
  createCreditNoteAction,
  createInvoiceAction,
  recordPaymentAction,
  reversePaymentAction,
  voidInvoiceAction,
} from "@/app/actions/billing";
import { IDLE_FORM_STATE, type FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/web/SubmitButton";
import { FormMessage } from "@/components/web/states";

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200";
const labelClass = "mb-1 block text-sm font-medium text-slate-700";

export function CreateInvoiceForm({
  projects,
  defaultMonth,
}: {
  projects: readonly { id: string; name: string }[];
  defaultMonth: string;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    createInvoiceAction,
    IDLE_FORM_STATE,
  );
  const result =
    state.status === "success"
      ? (state.data as { id?: string; invoiceNumber?: string })
      : null;
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Invoice generated." />
      {result?.id ? (
        <p className="text-sm text-slate-700">
          Created{" "}
          <Link
            href={`/invoices/${result.id}`}
            className="font-semibold text-indigo-700"
          >
            {result.invoiceNumber ?? "invoice"}
          </Link>
        </p>
      ) : null}
      <div className="grid gap-4 md:grid-cols-4">
        <div>
          <label htmlFor="invoiceProject" className={labelClass}>
            Project
          </label>
          <select
            id="invoiceProject"
            name="projectId"
            required
            className={inputClass}
          >
            <option value="">Select project</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="invoiceMonth" className={labelClass}>
            Month
          </label>
          <input
            id="invoiceMonth"
            name="month"
            type="month"
            required
            defaultValue={defaultMonth}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="invoiceKind" className={labelClass}>
            Kind
          </label>
          <select
            id="invoiceKind"
            name="kind"
            defaultValue="REGULAR"
            className={inputClass}
          >
            <option value="REGULAR">Regular</option>
            <option value="SUPPLEMENTARY">Supplementary</option>
          </select>
        </div>
        <div>
          <label htmlFor="createInvoicePin" className={labelClass}>
            Step-up PIN
          </label>
          <input
            id="createInvoicePin"
            name="pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Generating...">Generate invoice</SubmitButton>
    </form>
  );
}

export function VoidInvoiceForm({
  invoiceId,
  version,
}: {
  invoiceId: string;
  version: number;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    voidInvoiceAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Invoice voided." />
      <input type="hidden" name="id" value={invoiceId} />
      <input type="hidden" name="version" value={version} />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="voidReason" className={labelClass}>
            Reason
          </label>
          <input
            id="voidReason"
            name="reason"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="voidPin" className={labelClass}>
            Step-up PIN
          </label>
          <input
            id="voidPin"
            name="pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Voiding...">Void invoice</SubmitButton>
    </form>
  );
}

export function RecordPaymentForm({ invoiceId }: { invoiceId: string }) {
  const [state, formAction] = useActionState<FormState, FormData>(
    recordPaymentAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Payment recorded." />
      <input type="hidden" name="id" value={invoiceId} />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="paymentAmount" className={labelClass}>
            Amount (INR)
          </label>
          <input
            id="paymentAmount"
            name="amount"
            required
            inputMode="decimal"
            placeholder="10000.00"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="paymentReceivedOn" className={labelClass}>
            Received on
          </label>
          <input
            id="paymentReceivedOn"
            name="receivedOn"
            type="date"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="paymentMethod" className={labelClass}>
            Method
          </label>
          <select
            id="paymentMethod"
            name="method"
            defaultValue="BANK_TRANSFER"
            className={inputClass}
          >
            <option value="BANK_TRANSFER">Bank transfer</option>
            <option value="UPI">UPI</option>
            <option value="CHEQUE">Cheque</option>
            <option value="CASH">Cash</option>
            <option value="OTHER">Other</option>
          </select>
        </div>
        <div>
          <label htmlFor="paymentReference" className={labelClass}>
            Reference
          </label>
          <input
            id="paymentReference"
            name="reference"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="paymentPin" className={labelClass}>
            Step-up PIN
          </label>
          <input
            id="paymentPin"
            name="pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Recording...">Record payment</SubmitButton>
    </form>
  );
}

export function ReversePaymentForm({
  invoiceId,
  paymentId,
}: {
  invoiceId: string;
  paymentId: string;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    reversePaymentAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-3">
      <FormMessage state={state} successMessage="Payment reversed." />
      <input type="hidden" name="id" value={invoiceId} />
      <input type="hidden" name="paymentId" value={paymentId} />
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <label
            htmlFor={`reverseReason-${paymentId}`}
            className={labelClass}
          >
            Reversal reason
          </label>
          <input
            id={`reverseReason-${paymentId}`}
            name="reason"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor={`reversePin-${paymentId}`} className={labelClass}>
            Step-up PIN
          </label>
          <input
            id={`reversePin-${paymentId}`}
            name="pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Reversing...">Reverse payment</SubmitButton>
    </form>
  );
}

export function CreateCreditNoteForm({
  invoiceId,
  lines,
}: {
  invoiceId: string;
  lines: readonly { id: string; label: string }[];
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    createCreditNoteAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Credit note issued." />
      <input type="hidden" name="id" value={invoiceId} />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="creditNoteLine" className={labelClass}>
            Invoice line
          </label>
          <select
            id="creditNoteLine"
            name="invoiceLineId"
            required
            className={inputClass}
          >
            <option value="">Select line</option>
            {lines.map((line) => (
              <option key={line.id} value={line.id}>
                {line.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="creditNoteTaxable" className={labelClass}>
            Taxable amount (INR)
          </label>
          <input
            id="creditNoteTaxable"
            name="taxable"
            required
            inputMode="decimal"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="creditNoteReason" className={labelClass}>
            Reason
          </label>
          <input
            id="creditNoteReason"
            name="reason"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="creditNotePin" className={labelClass}>
            Step-up PIN
          </label>
          <input
            id="creditNotePin"
            name="pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Issuing...">Issue credit note</SubmitButton>
    </form>
  );
}
