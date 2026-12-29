"use client";

import { useActionState } from "react";

import {
  adjustAdvanceAction,
  createRecoveryAction,
  giveAdvanceAction,
} from "@/app/actions/payroll";
import { IDLE_FORM_STATE, type FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/web/SubmitButton";
import { FormMessage } from "@/components/web/states";

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200";
const labelClass = "mb-1 block text-sm font-medium text-slate-700";

export function GiveAdvanceForm({
  employees,
}: {
  employees: readonly { id: string; name: string }[];
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    giveAdvanceAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Advance issued." />
      <fieldset>
        <legend className={labelClass}>Employees</legend>
        <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-3">
          {employees.map((employee) => (
            <label
              key={employee.id}
              className="flex items-center gap-2 text-sm text-slate-700"
            >
              <input
                type="checkbox"
                name="employeeIds"
                value={employee.id}
              />
              {employee.name}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="advanceAmount" className={labelClass}>
            Amount (INR)
          </label>
          <input
            id="advanceAmount"
            name="amount"
            inputMode="decimal"
            placeholder="5000.00"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="advanceGivenOn" className={labelClass}>
            Given on
          </label>
          <input
            id="advanceGivenOn"
            name="givenOn"
            type="date"
            required
            className={inputClass}
          />
        </div>
        <div className="md:col-span-2">
          <label htmlFor="advanceNote" className={labelClass}>
            Note
          </label>
          <input id="advanceNote" name="note" className={inputClass} />
        </div>
        <div>
          <label htmlFor="advancePin" className={labelClass}>
            Step-up PIN
          </label>
          <input
            id="advancePin"
            name="pin"
            inputMode="numeric"
            maxLength={4}
            required
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Issuing...">Give advance</SubmitButton>
    </form>
  );
}

export function AdjustAdvanceForm({ advanceId }: { advanceId: string }) {
  const [state, formAction] = useActionState<FormState, FormData>(
    adjustAdvanceAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-3">
      <FormMessage state={state} successMessage="Advance adjusted." />
      <input type="hidden" name="id" value={advanceId} />
      <div className="grid gap-3 md:grid-cols-3">
        <div>
          <label htmlFor={`delta-${advanceId}`} className={labelClass}>
            Change (INR, negative waives)
          </label>
          <input
            id={`delta-${advanceId}`}
            name="deltaAmount"
            inputMode="decimal"
            placeholder="-100.00"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor={`note-${advanceId}`} className={labelClass}>
            Note
          </label>
          <input
            id={`note-${advanceId}`}
            name="note"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor={`pin-${advanceId}`} className={labelClass}>
            Step-up PIN
          </label>
          <input
            id={`pin-${advanceId}`}
            name="pin"
            inputMode="numeric"
            maxLength={4}
            required
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Adjusting...">Adjust advance</SubmitButton>
    </form>
  );
}

export function CreateRecoveryForm({
  employees,
}: {
  employees: readonly { id: string; name: string }[];
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    createRecoveryAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Recovery created." />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="recoveryEmployee" className={labelClass}>
            Employee
          </label>
          <select
            id="recoveryEmployee"
            name="employeeId"
            required
            className={inputClass}
          >
            <option value="">Select employee</option>
            {employees.map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="recoveryCategory" className={labelClass}>
            Category
          </label>
          <input
            id="recoveryCategory"
            name="category"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="recoveryAmount" className={labelClass}>
            Amount (INR)
          </label>
          <input
            id="recoveryAmount"
            name="amount"
            inputMode="decimal"
            placeholder="300.00"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="recoveryDate" className={labelClass}>
            Effective date
          </label>
          <input
            id="recoveryDate"
            name="effectiveDate"
            type="date"
            required
            className={inputClass}
          />
        </div>
        <div className="md:col-span-2">
          <label htmlFor="recoveryReason" className={labelClass}>
            Reason
          </label>
          <input
            id="recoveryReason"
            name="reason"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="recoveryPin" className={labelClass}>
            Step-up PIN
          </label>
          <input
            id="recoveryPin"
            name="pin"
            inputMode="numeric"
            maxLength={4}
            required
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Creating...">Create recovery</SubmitButton>
    </form>
  );
}
