"use client";

import { StepHeader } from "@/components/employees/StepHeader";
import type { EmployeeStepProps } from "./types";

export function BankDetails({ formValues }: EmployeeStepProps) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-card">
      <StepHeader title="Bank Details" step={5} />

      <div className="mt-8 rounded-lg border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-slate-500">
        Bank details will be captured here once your organization enables
        payroll integration.
        <div className="mt-4 text-sm text-slate-600">
          Current status:{" "}
          <span className="font-semibold text-slate-900">
            {formValues.status}
          </span>
        </div>
      </div>
    </div>
  );
}
