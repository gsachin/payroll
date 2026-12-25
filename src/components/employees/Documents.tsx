"use client";

import { StepHeader } from "@/components/employees/StepHeader";
import type { EmployeeStepProps } from "./types";

export function Documents({}: EmployeeStepProps) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-card">
      <StepHeader title="Document Upload" step={4} />

      <div className="mt-8 rounded-3xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-slate-500">
        Upload employee documents or attach necessary files here. Required
        fields are not defined yet for this step.
      </div>
    </div>
  );
}
