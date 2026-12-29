"use client";

import { useActionState } from "react";

import {
  createAdjustmentAction,
  draftPayRunAction,
  exportPayrollAction,
  lockPayRunAction,
  payLineAction,
  reversePayLineAction,
  voidPayRunAction,
} from "@/app/actions/payroll";
import { IDLE_FORM_STATE, type FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/web/SubmitButton";
import { FormMessage } from "@/components/web/states";

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200";
const labelClass = "mb-1 block text-sm font-medium text-slate-700";

export function ExportPayrollForm({
  defaultMonth,
  projects,
}: {
  defaultMonth: string;
  projects: readonly { id: string; name: string }[];
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    exportPayrollAction,
    IDLE_FORM_STATE,
  );
  const result =
    state.status === "success"
      ? (state.data as { fileId?: string; status?: string })
      : null;
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Payroll export ready." />
      {result?.fileId ? (
        <p className="text-sm text-slate-700">
          Export file: <span className="font-mono">{result.fileId}</span> (
          {result.status})
        </p>
      ) : null}
      <div className="grid gap-4 md:grid-cols-3">
        <div>
          <label htmlFor="exportPayrollMonth" className={labelClass}>
            Month
          </label>
          <input
            id="exportPayrollMonth"
            name="month"
            type="month"
            required
            defaultValue={defaultMonth}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="exportPayrollProject" className={labelClass}>
            Project
          </label>
          <select
            id="exportPayrollProject"
            name="projectId"
            defaultValue=""
            className={inputClass}
          >
            <option value="">All projects</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </div>
        <div className="self-end">
          <SubmitButton pendingLabel="Exporting...">Export CSV</SubmitButton>
        </div>
      </div>
    </form>
  );
}

export function DraftPayRunForm() {
  const [state, formAction] = useActionState<FormState, FormData>(
    draftPayRunAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Pay run drafted." />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="periodStart" className={labelClass}>
            Period start
          </label>
          <input
            id="periodStart"
            name="periodStart"
            type="date"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="periodEnd" className={labelClass}>
            Period end
          </label>
          <input
            id="periodEnd"
            name="periodEnd"
            type="date"
            required
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Drafting...">Draft pay run</SubmitButton>
    </form>
  );
}

export function LockPayRunForm({
  runId,
  version,
  unmarkedDays,
}: {
  runId: string;
  version: number;
  unmarkedDays: number;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    lockPayRunAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Pay run locked." />
      <input type="hidden" name="id" value={runId} />
      <input type="hidden" name="version" value={version} />
      {unmarkedDays > 0 ? (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" name="acknowledgeUnmarked" />
          Acknowledge {unmarkedDays} unmarked day(s)
        </label>
      ) : null}
      <div className="max-w-xs">
        <label htmlFor="lockPin" className={labelClass}>
          Step-up PIN
        </label>
        <input
          id="lockPin"
          name="pin"
          inputMode="numeric"
          maxLength={4}
          required
          className={inputClass}
        />
      </div>
      <SubmitButton pendingLabel="Locking...">Lock pay run</SubmitButton>
    </form>
  );
}

export function VoidPayRunForm({
  runId,
  version,
}: {
  runId: string;
  version: number;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    voidPayRunAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Pay run voided." />
      <input type="hidden" name="id" value={runId} />
      <input type="hidden" name="version" value={version} />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="md:col-span-2">
          <label htmlFor="voidReason" className={labelClass}>
            Void reason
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
            inputMode="numeric"
            maxLength={4}
            required
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Voiding...">Void pay run</SubmitButton>
    </form>
  );
}

export function PayLineForm({
  runId,
  lineId,
  version,
}: {
  runId: string;
  lineId: string;
  version: number;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    payLineAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-3">
      <FormMessage state={state} successMessage="Payment recorded." />
      <input type="hidden" name="id" value={lineId} />
      <input type="hidden" name="runId" value={runId} />
      <input type="hidden" name="version" value={version} />
      <div className="grid gap-3 md:grid-cols-3">
        <div>
          <label htmlFor={`paidOn-${lineId}`} className={labelClass}>
            Paid on
          </label>
          <input
            id={`paidOn-${lineId}`}
            name="paidOn"
            type="date"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor={`reference-${lineId}`} className={labelClass}>
            Reference
          </label>
          <input
            id={`reference-${lineId}`}
            name="reference"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor={`payPin-${lineId}`} className={labelClass}>
            Step-up PIN
          </label>
          <input
            id={`payPin-${lineId}`}
            name="pin"
            inputMode="numeric"
            maxLength={4}
            required
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Recording...">Mark paid</SubmitButton>
    </form>
  );
}

export function ReversePayLineForm({
  runId,
  lineId,
  version,
}: {
  runId: string;
  lineId: string;
  version: number;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    reversePayLineAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-3">
      <FormMessage state={state} successMessage="Payment reversed." />
      <input type="hidden" name="id" value={lineId} />
      <input type="hidden" name="runId" value={runId} />
      <input type="hidden" name="version" value={version} />
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <label htmlFor={`reverseReason-${lineId}`} className={labelClass}>
            Reversal reason
          </label>
          <input
            id={`reverseReason-${lineId}`}
            name="reason"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor={`reversePin-${lineId}`} className={labelClass}>
            Step-up PIN
          </label>
          <input
            id={`reversePin-${lineId}`}
            name="pin"
            inputMode="numeric"
            maxLength={4}
            required
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Reversing...">Reverse payment</SubmitButton>
    </form>
  );
}

export function CreateAdjustmentForm({
  employees,
}: {
  employees: readonly { id: string; name: string }[];
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    createAdjustmentAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Adjustment created." />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="adjustmentEmployee" className={labelClass}>
            Employee
          </label>
          <select
            id="adjustmentEmployee"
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
          <label htmlFor="adjustmentAmount" className={labelClass}>
            Amount (INR; negative deducts)
          </label>
          <input
            id="adjustmentAmount"
            name="amount"
            inputMode="decimal"
            placeholder="500.00"
            required
            className={inputClass}
          />
        </div>
        <div className="md:col-span-2">
          <label htmlFor="adjustmentReason" className={labelClass}>
            Reason
          </label>
          <input
            id="adjustmentReason"
            name="reason"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="adjustmentPin" className={labelClass}>
            Step-up PIN
          </label>
          <input
            id="adjustmentPin"
            name="pin"
            inputMode="numeric"
            maxLength={4}
            required
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Creating...">Create adjustment</SubmitButton>
    </form>
  );
}
