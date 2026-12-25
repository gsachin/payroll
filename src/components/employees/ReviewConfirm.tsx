"use client";

import { StepHeader } from "@/components/employees/StepHeader";
import type { EmployeeStepProps } from "./types";

export function ReviewConfirm({ formValues }: EmployeeStepProps) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-card">
      <StepHeader title="Review & Confirm" step={7} />

      <div className="mt-8 grid gap-4 rounded-lg border border-dashed border-slate-200 bg-slate-50 p-6 text-slate-700">
        <p className="text-sm text-slate-500">
          Please verify the most important fields before submitting.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-lg bg-white p-4 shadow-sm">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
              Employee
            </p>
            <p className="mt-2 font-semibold text-slate-900">
              {formValues.fullName || "Not provided"}
            </p>
            <p className="text-sm text-slate-500">
              {formValues.email || "No email"}
            </p>
          </div>
          <div className="rounded-lg bg-white p-4 shadow-sm">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
              Employment
            </p>
            <p className="mt-2 font-semibold text-slate-900">
              {formValues.designation || "Not provided"}
            </p>
            <p className="text-sm text-slate-500">{formValues.status}</p>
          </div>
          <div className="rounded-lg bg-white p-4 shadow-sm">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
              Address
            </p>
            <p className="mt-2 font-semibold text-slate-900">
              {formValues.city || "No city"}
            </p>
            <p className="text-sm text-slate-500">
              {formValues.state || "No state"}
            </p>
          </div>
          <div className="rounded-lg bg-white p-4 shadow-sm">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
              Identifiers
            </p>
            <p className="mt-2 font-semibold text-slate-900">
              {formValues.aadhaarNumber || "No Aadhaar"}
            </p>
            <p className="text-sm text-slate-500">
              {formValues.panNumber || "No PAN"}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
