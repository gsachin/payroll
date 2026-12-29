"use client";

import { useActionState } from "react";

import {
  addRequestMessageAction,
  cancelRequestAction,
  createLeaveRequestAction,
  createProfileChangeRequestAction,
  createQueryRequestAction,
  decideRequestAction,
  submitExpenseAction,
} from "@/app/actions/requests";
import { IDLE_FORM_STATE, type FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/web/SubmitButton";
import { FormMessage } from "@/components/web/states";

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200";
const labelClass = "mb-1 block text-sm font-medium text-slate-700";

export function CreateLeaveRequestForm({
  leaveTypes,
}: {
  leaveTypes: readonly { id: string; name: string }[];
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    createLeaveRequestAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Leave request submitted." />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="leaveTypeId" className={labelClass}>
            Leave type
          </label>
          <select
            id="leaveTypeId"
            name="leaveTypeId"
            required
            className={inputClass}
          >
            <option value="">Select leave type</option>
            {leaveTypes.map((leaveType) => (
              <option key={leaveType.id} value={leaveType.id}>
                {leaveType.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="leaveFromDate" className={labelClass}>
            From date
          </label>
          <input
            id="leaveFromDate"
            name="fromDate"
            type="date"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="leaveToDate" className={labelClass}>
            To date
          </label>
          <input
            id="leaveToDate"
            name="toDate"
            type="date"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="leaveMessage" className={labelClass}>
            Reason
          </label>
          <input id="leaveMessage" name="message" className={inputClass} />
        </div>
      </div>
      <SubmitButton pendingLabel="Submitting...">Request leave</SubmitButton>
    </form>
  );
}

export function SubmitExpenseForm() {
  const [state, formAction] = useActionState<FormState, FormData>(
    submitExpenseAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Expense claim submitted." />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="expenseFile" className={labelClass}>
            Receipt
          </label>
          <input
            id="expenseFile"
            name="file"
            type="file"
            required
            accept="application/pdf,image/jpeg,image/png,image/webp"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="expenseAmount" className={labelClass}>
            Amount (INR)
          </label>
          <input
            id="expenseAmount"
            name="amount"
            required
            inputMode="decimal"
            placeholder="1250.00"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="expenseDate" className={labelClass}>
            Expense date
          </label>
          <input
            id="expenseDate"
            name="expenseDate"
            type="date"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="expenseCategory" className={labelClass}>
            Category
          </label>
          <input
            id="expenseCategory"
            name="category"
            required
            placeholder="TRAVEL"
            className={inputClass}
          />
        </div>
        <div className="md:col-span-2">
          <label htmlFor="expenseMessage" className={labelClass}>
            Description
          </label>
          <input id="expenseMessage" name="message" className={inputClass} />
        </div>
      </div>
      <SubmitButton pendingLabel="Submitting...">Submit expense</SubmitButton>
    </form>
  );
}

export function CreateQueryRequestForm({
  requestType,
  title,
}: {
  requestType: "PAY_QUERY" | "ASK_PAYROLL_ADMIN";
  title: string;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    createQueryRequestAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Request submitted." />
      <input type="hidden" name="type" value={requestType} />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label
            htmlFor={`queryCategory-${requestType}`}
            className={labelClass}
          >
            Category
          </label>
          <input
            id={`queryCategory-${requestType}`}
            name="category"
            required
            placeholder="SALARY, TAX, ATTENDANCE"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor={`queryWorkDate-${requestType}`} className={labelClass}>
            Work date (optional)
          </label>
          <input
            id={`queryWorkDate-${requestType}`}
            name="workDate"
            type="date"
            className={inputClass}
          />
        </div>
        <div className="md:col-span-2">
          <label htmlFor={`queryMessage-${requestType}`} className={labelClass}>
            Message
          </label>
          <textarea
            id={`queryMessage-${requestType}`}
            name="message"
            required
            rows={3}
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Submitting...">{title}</SubmitButton>
    </form>
  );
}

export function ProfileChangeForm() {
  const [state, formAction] = useActionState<FormState, FormData>(
    createProfileChangeRequestAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage
        state={state}
        successMessage="Profile change request submitted."
      />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="profileFullName" className={labelClass}>
            Full name
          </label>
          <input id="profileFullName" name="fullName" className={inputClass} />
        </div>
        <div>
          <label htmlFor="profileMobile" className={labelClass}>
            Mobile
          </label>
          <input id="profileMobile" name="mobile" className={inputClass} />
        </div>
        <div>
          <label htmlFor="profileBankName" className={labelClass}>
            Bank account name
          </label>
          <input
            id="profileBankName"
            name="bankAccountName"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="profileBankNumber" className={labelClass}>
            Bank account number
          </label>
          <input
            id="profileBankNumber"
            name="bankAccountNumber"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="profileBankIfsc" className={labelClass}>
            Bank IFSC
          </label>
          <input id="profileBankIfsc" name="bankIfsc" className={inputClass} />
        </div>
        <div>
          <label htmlFor="profileIdNumber" className={labelClass}>
            ID number
          </label>
          <input
            id="profileIdNumber"
            name="idNumber"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="profilePin" className={labelClass}>
            Step-up PIN (for mobile, bank or ID changes)
          </label>
          <input
            id="profilePin"
            name="pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Submitting...">
        Request profile change
      </SubmitButton>
    </form>
  );
}

export function RequestMessageForm({ requestId }: { requestId: string }) {
  const [state, formAction] = useActionState<FormState, FormData>(
    addRequestMessageAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-3">
      <FormMessage state={state} successMessage="Message added." />
      <input type="hidden" name="id" value={requestId} />
      <div>
        <label htmlFor="requestMessageBody" className={labelClass}>
          Message
        </label>
        <textarea
          id="requestMessageBody"
          name="body"
          required
          rows={3}
          className={inputClass}
        />
      </div>
      <SubmitButton pendingLabel="Sending...">Add message</SubmitButton>
    </form>
  );
}

export function DecideRequestForm({
  requestId,
  version,
}: {
  requestId: string;
  version: number;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    decideRequestAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-3">
      <FormMessage state={state} successMessage="Decision recorded." />
      <input type="hidden" name="id" value={requestId} />
      <input type="hidden" name="version" value={version} />
      <div className="grid gap-3 md:grid-cols-3">
        <div>
          <label htmlFor="decision" className={labelClass}>
            Decision
          </label>
          <select
            id="decision"
            name="decision"
            defaultValue="APPROVE"
            className={inputClass}
          >
            <option value="APPROVE">Approve</option>
            <option value="RETURN">Return</option>
            <option value="REJECT">Reject</option>
          </select>
        </div>
        <div>
          <label htmlFor="decisionApprovedAmount" className={labelClass}>
            Approved amount (INR, optional)
          </label>
          <input
            id="decisionApprovedAmount"
            name="approvedAmount"
            inputMode="decimal"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="decisionComment" className={labelClass}>
            Comment
          </label>
          <input id="decisionComment" name="comment" className={inputClass} />
        </div>
      </div>
      <SubmitButton pendingLabel="Recording...">Submit decision</SubmitButton>
    </form>
  );
}

export function CancelRequestForm({
  requestId,
  version,
}: {
  requestId: string;
  version: number;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    cancelRequestAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-3">
      <FormMessage state={state} successMessage="Request cancelled." />
      <input type="hidden" name="id" value={requestId} />
      <input type="hidden" name="version" value={version} />
      <div>
        <label htmlFor="cancelReason" className={labelClass}>
          Cancellation reason
        </label>
        <input id="cancelReason" name="reason" required className={inputClass} />
      </div>
      <SubmitButton pendingLabel="Cancelling...">Cancel request</SubmitButton>
    </form>
  );
}
