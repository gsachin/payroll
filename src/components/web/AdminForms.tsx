"use client";

import { useActionState } from "react";

import {
  createLeaveTypeAction,
  createPolicyVersionAction,
  updateLeaveTypeAction,
} from "@/app/actions/admin";
import { IDLE_FORM_STATE, type FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/web/SubmitButton";
import { FormMessage } from "@/components/web/states";

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200";
const labelClass = "mb-1 block text-sm font-medium text-slate-700";

export function CreateLeaveTypeForm() {
  const [state, formAction] = useActionState<FormState, FormData>(
    createLeaveTypeAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Leave type created." />
      <div className="grid gap-4 md:grid-cols-4">
        <div>
          <label htmlFor="leaveTypeCode" className={labelClass}>
            Code
          </label>
          <input
            id="leaveTypeCode"
            name="code"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="leaveTypeName" className={labelClass}>
            Name
          </label>
          <input
            id="leaveTypeName"
            name="name"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="leaveTypeAnnualDays" className={labelClass}>
            Annual days
          </label>
          <input
            id="leaveTypeAnnualDays"
            name="annualDays"
            required
            inputMode="decimal"
            placeholder="12"
            className={inputClass}
          />
        </div>
        <div className="flex flex-wrap items-center gap-4 self-end pb-2 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="paid" defaultChecked />
            Paid
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="billable" />
            Billable
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="active" defaultChecked />
            Active
          </label>
        </div>
      </div>
      <SubmitButton pendingLabel="Creating...">Create leave type</SubmitButton>
    </form>
  );
}

export function UpdateLeaveTypeForm({
  leaveType,
}: {
  leaveType: {
    id: string;
    code: string;
    name: string;
    paid: boolean;
    billable: boolean;
    annualDays: number;
    active: boolean;
  };
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    updateLeaveTypeAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Leave type updated." />
      <input type="hidden" name="id" value={leaveType.id} />
      <div className="grid gap-4 md:grid-cols-4">
        <div>
          <label htmlFor={`leaveCode-${leaveType.id}`} className={labelClass}>
            Code
          </label>
          <input
            id={`leaveCode-${leaveType.id}`}
            name="code"
            required
            defaultValue={leaveType.code}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor={`leaveName-${leaveType.id}`} className={labelClass}>
            Name
          </label>
          <input
            id={`leaveName-${leaveType.id}`}
            name="name"
            required
            defaultValue={leaveType.name}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor={`leaveDays-${leaveType.id}`} className={labelClass}>
            Annual days
          </label>
          <input
            id={`leaveDays-${leaveType.id}`}
            name="annualDays"
            required
            inputMode="decimal"
            defaultValue={String(leaveType.annualDays)}
            className={inputClass}
          />
        </div>
        <div className="flex flex-wrap items-center gap-4 self-end pb-2 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="paid"
              defaultChecked={leaveType.paid}
            />
            Paid
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="billable"
              defaultChecked={leaveType.billable}
            />
            Billable
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="active"
              defaultChecked={leaveType.active}
            />
            Active
          </label>
        </div>
      </div>
      <SubmitButton pendingLabel="Updating...">Update leave type</SubmitButton>
    </form>
  );
}

export function CreatePolicyVersionForm({
  projects,
}: {
  projects: readonly { id: string; name: string }[];
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    createPolicyVersionAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Policy version created." />
      <div className="grid gap-4 md:grid-cols-3">
        <div>
          <label htmlFor="policyProject" className={labelClass}>
            Scope
          </label>
          <select
            id="policyProject"
            name="projectId"
            defaultValue=""
            className={inputClass}
          >
            <option value="">Organization default</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="policyEffectiveFrom" className={labelClass}>
            Effective from
          </label>
          <input
            id="policyEffectiveFrom"
            name="effectiveFrom"
            type="date"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="policyPin" className={labelClass}>
            Step-up PIN
          </label>
          <input
            id="policyPin"
            name="pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            className={inputClass}
          />
        </div>
      </div>
      <div>
        <label htmlFor="policyRules" className={labelClass}>
          Rules (JSON object)
        </label>
        <textarea
          id="policyRules"
          name="rules"
          required
          rows={8}
          defaultValue={"{}"}
          className={`${inputClass} font-mono`}
        />
      </div>
      <SubmitButton pendingLabel="Saving...">Create policy version</SubmitButton>
    </form>
  );
}
