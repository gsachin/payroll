"use client";

import { useActionState } from "react";

import {
  archivePersonAction,
  createPersonAction,
  deleteTestPersonAction,
  updatePersonAction,
} from "@/app/actions/people";
import { IDLE_FORM_STATE, type FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/web/SubmitButton";
import { FormMessage } from "@/components/web/states";

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200";
const labelClass = "mb-1 block text-sm font-medium text-slate-700";

const ROLES = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "EMPLOYEE",
  "VIEWER",
] as const;

export type PersonFormValue = {
  id: string;
  fullName: string;
  role: string;
  email?: string;
  mobile?: string;
  version: number;
};

export function CreatePersonForm() {
  const [state, formAction] = useActionState<FormState, FormData>(
    createPersonAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Person created." />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="fullName" className={labelClass}>
            Full name
          </label>
          <input id="fullName" name="fullName" required className={inputClass} />
        </div>
        <div>
          <label htmlFor="role" className={labelClass}>
            Role
          </label>
          <select id="role" name="role" defaultValue="EMPLOYEE" className={inputClass}>
            {ROLES.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="email" className={labelClass}>
            Email
          </label>
          <input id="email" name="email" type="email" className={inputClass} />
        </div>
        <div>
          <label htmlFor="mobile" className={labelClass}>
            Mobile
          </label>
          <input id="mobile" name="mobile" inputMode="numeric" className={inputClass} />
        </div>
        <div>
          <label htmlFor="joinedOn" className={labelClass}>
            Joining date
          </label>
          <input
            id="joinedOn"
            name="joinedOn"
            type="date"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="bankAccountName" className={labelClass}>
            Bank account name
          </label>
          <input id="bankAccountName" name="bankAccountName" className={inputClass} />
        </div>
        <div>
          <label htmlFor="bankAccountNumber" className={labelClass}>
            Bank account number
          </label>
          <input id="bankAccountNumber" name="bankAccountNumber" className={inputClass} />
        </div>
        <div>
          <label htmlFor="bankIfsc" className={labelClass}>
            IFSC code
          </label>
          <input id="bankIfsc" name="bankIfsc" className={inputClass} />
        </div>
        <div>
          <label htmlFor="idNumber" className={labelClass}>
            Aadhaar number
          </label>
          <input id="idNumber" name="idNumber" inputMode="numeric" className={inputClass} />
        </div>
        <div className="md:col-span-2">
          <label htmlFor="address" className={labelClass}>
            Address
          </label>
          <textarea id="address" name="address" rows={2} className={inputClass} />
        </div>
      </div>
      <p className="text-xs text-slate-500">
        Provide at least one of email or mobile so the person can sign in.
      </p>
      <SubmitButton pendingLabel="Creating...">Create person</SubmitButton>
    </form>
  );
}

export function UpdatePersonForm({ person }: { person: PersonFormValue }) {
  const [state, formAction] = useActionState<FormState, FormData>(
    updatePersonAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Person updated." />
      <input type="hidden" name="id" value={person.id} />
      <input type="hidden" name="version" value={person.version} />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="updateFullName" className={labelClass}>
            Full name
          </label>
          <input
            id="updateFullName"
            name="fullName"
            required
            defaultValue={person.fullName}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="updateRole" className={labelClass}>
            Role
          </label>
          <select
            id="updateRole"
            name="role"
            defaultValue={person.role}
            className={inputClass}
          >
            {ROLES.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="updateEmail" className={labelClass}>
            Email
          </label>
          <input
            id="updateEmail"
            name="email"
            type="email"
            defaultValue={person.email ?? ""}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="updateMobile" className={labelClass}>
            Mobile
          </label>
          <input
            id="updateMobile"
            name="mobile"
            defaultValue={person.mobile ?? ""}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="updatePin" className={labelClass}>
            Step-up PIN
          </label>
          <input
            id="updatePin"
            name="pin"
            inputMode="numeric"
            pattern="\d{4}"
            maxLength={4}
            required
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Updating...">Update person</SubmitButton>
    </form>
  );
}

export function ArchivePersonForm({ person }: { person: PersonFormValue }) {
  const [state, formAction] = useActionState<FormState, FormData>(
    archivePersonAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Person archived." />
      <input type="hidden" name="id" value={person.id} />
      <input type="hidden" name="version" value={person.version} />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="archiveReason" className={labelClass}>
            Archive reason
          </label>
          <input
            id="archiveReason"
            name="reason"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="archivePin" className={labelClass}>
            Step-up PIN
          </label>
          <input
            id="archivePin"
            name="pin"
            inputMode="numeric"
            pattern="\d{4}"
            maxLength={4}
            required
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Archiving...">Archive person</SubmitButton>
    </form>
  );
}

export function DeleteTestPersonForm({ person }: { person: PersonFormValue }) {
  const [state, formAction] = useActionState<FormState, FormData>(
    deleteTestPersonAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Test person deleted." />
      <input type="hidden" name="id" value={person.id} />
      <div className="max-w-xs">
        <label htmlFor="deletePin" className={labelClass}>
          Step-up PIN
        </label>
        <input
          id="deletePin"
          name="pin"
          inputMode="numeric"
          pattern="\d{4}"
          maxLength={4}
          required
          className={inputClass}
        />
      </div>
      <p className="text-xs text-slate-500">
        Test accounts without history can be permanently deleted. Use archive
        when the person has any history.
      </p>
      <SubmitButton pendingLabel="Deleting...">Delete test person</SubmitButton>
    </form>
  );
}
