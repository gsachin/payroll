"use client";

import { useActionState } from "react";

import {
  setPinAction,
  updateOrganizationAction,
  updatePreferencesAction,
} from "@/app/actions/settings";
import { IDLE_FORM_STATE, type FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/web/SubmitButton";
import { FormMessage } from "@/components/web/states";

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200";

export function PreferencesForm({
  locale,
  emailEnabled,
}: {
  locale: string;
  emailEnabled: boolean;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    updatePreferencesAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} />
      <div>
        <label htmlFor="locale" className="mb-1 block text-sm font-medium">
          Language
        </label>
        <select
          id="locale"
          name="locale"
          defaultValue={locale}
          className={inputClass}
        >
          <option value="en">English</option>
          <option value="hi">Hindi</option>
        </select>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="notifyEmail"
          defaultChecked={emailEnabled}
        />
        Email notifications
      </label>
      <SubmitButton>Save preferences</SubmitButton>
    </form>
  );
}

export function OrganizationForm({
  organization,
}: {
  organization: {
    name: string;
    legalName?: string;
    address?: string;
    city?: string;
    state?: string;
    stateCode?: string;
    pinCode?: string;
    gstin?: string;
    version: number;
  };
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    updateOrganizationAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} />
      <input type="hidden" name="version" value={organization.version} />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="orgName" className="mb-1 block text-sm font-medium">
            Organization name
          </label>
          <input
            id="orgName"
            name="name"
            required
            defaultValue={organization.name}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="legalName" className="mb-1 block text-sm font-medium">
            Legal name
          </label>
          <input
            id="legalName"
            name="legalName"
            defaultValue={organization.legalName ?? ""}
            className={inputClass}
          />
        </div>
        <div className="md:col-span-2">
          <label htmlFor="address" className="mb-1 block text-sm font-medium">
            Address
          </label>
          <input
            id="address"
            name="address"
            defaultValue={organization.address ?? ""}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="city" className="mb-1 block text-sm font-medium">
            City
          </label>
          <input
            id="city"
            name="city"
            defaultValue={organization.city ?? ""}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="state" className="mb-1 block text-sm font-medium">
            State
          </label>
          <input
            id="state"
            name="state"
            defaultValue={organization.state ?? ""}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="stateCode" className="mb-1 block text-sm font-medium">
            State code
          </label>
          <input
            id="stateCode"
            name="stateCode"
            defaultValue={organization.stateCode ?? ""}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="pinCode" className="mb-1 block text-sm font-medium">
            PIN code
          </label>
          <input
            id="pinCode"
            name="pinCode"
            defaultValue={organization.pinCode ?? ""}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="gstin" className="mb-1 block text-sm font-medium">
            GSTIN
          </label>
          <input
            id="gstin"
            name="gstin"
            defaultValue={organization.gstin ?? ""}
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton>Save organization</SubmitButton>
    </form>
  );
}

export function PinForm() {
  const [state, formAction] = useActionState<FormState, FormData>(
    setPinAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Step-up PIN saved." />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="pinPassword" className="mb-1 block text-sm font-medium">
            Current password
          </label>
          <input
            id="pinPassword"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="pin" className="mb-1 block text-sm font-medium">
            4-digit step-up PIN
          </label>
          <input
            id="pin"
            name="pin"
            inputMode="numeric"
            pattern="\d{4}"
            maxLength={4}
            required
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton>Set PIN</SubmitButton>
    </form>
  );
}
