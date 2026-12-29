"use client";

import { useActionState } from "react";

import {
  exitPersonAction,
  finaliseSettlementAction,
  paySettlementAction,
} from "@/app/actions/payroll";
import { IDLE_FORM_STATE, type FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/web/SubmitButton";
import { FormMessage } from "@/components/web/states";

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200";
const labelClass = "mb-1 block text-sm font-medium text-slate-700";

const EXIT_REASONS = [
  "RESIGNATION",
  "TERMINATION",
  "CONTRACT_END",
  "RETIREMENT",
  "OTHER",
] as const;

export function ExitPersonForm({ personId }: { personId: string }) {
  const [state, formAction] = useActionState<FormState, FormData>(
    exitPersonAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Exit recorded." />
      <input type="hidden" name="id" value={personId} />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="lastWorkingDate" className={labelClass}>
            Last working date
          </label>
          <input
            id="lastWorkingDate"
            name="lastWorkingDate"
            type="date"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="exitReason" className={labelClass}>
            Reason
          </label>
          <select
            id="exitReason"
            name="reason"
            defaultValue="RESIGNATION"
            className={inputClass}
          >
            {EXIT_REASONS.map((reason) => (
              <option key={reason} value={reason}>
                {reason}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-2">
          <label htmlFor="exitNote" className={labelClass}>
            Note
          </label>
          <textarea
            id="exitNote"
            name="note"
            rows={2}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="exitPin" className={labelClass}>
            Step-up PIN
          </label>
          <input
            id="exitPin"
            name="pin"
            inputMode="numeric"
            maxLength={4}
            required
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Exiting...">Record exit</SubmitButton>
    </form>
  );
}

export function FinaliseSettlementForm({
  settlementId,
  personId,
  version,
}: {
  settlementId: string;
  personId: string;
  version: number;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    finaliseSettlementAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Settlement finalised." />
      <input type="hidden" name="id" value={settlementId} />
      <input type="hidden" name="personId" value={personId} />
      <input type="hidden" name="version" value={version} />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="finaliseReason" className={labelClass}>
            Finalisation reason
          </label>
          <input
            id="finaliseReason"
            name="reason"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="finalisePin" className={labelClass}>
            Step-up PIN
          </label>
          <input
            id="finalisePin"
            name="pin"
            inputMode="numeric"
            maxLength={4}
            required
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Finalising...">
        Finalise settlement
      </SubmitButton>
    </form>
  );
}

export function PaySettlementForm({
  settlementId,
  personId,
  version,
}: {
  settlementId: string;
  personId: string;
  version: number;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    paySettlementAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Settlement paid." />
      <input type="hidden" name="id" value={settlementId} />
      <input type="hidden" name="personId" value={personId} />
      <input type="hidden" name="version" value={version} />
      <div className="grid gap-4 md:grid-cols-3">
        <div>
          <label htmlFor="settlementPaidOn" className={labelClass}>
            Paid on
          </label>
          <input
            id="settlementPaidOn"
            name="paidOn"
            type="date"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="settlementReference" className={labelClass}>
            Reference
          </label>
          <input
            id="settlementReference"
            name="reference"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="settlementPin" className={labelClass}>
            Step-up PIN
          </label>
          <input
            id="settlementPin"
            name="pin"
            inputMode="numeric"
            maxLength={4}
            required
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Recording payment...">
        Mark settlement paid
      </SubmitButton>
    </form>
  );
}
