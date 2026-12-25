"use client";

import { StepHeader } from "@/components/employees/StepHeader";
import type { EmployeeStepProps } from "./types";

export function EmergencyContact({}: EmployeeStepProps) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-card">
      <StepHeader title="Emergency Contact" step={6} />

      <div className="mt-8 rounded-lg border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-slate-500">
        Add emergency contact details here. This step is optional for now and
        does not block progression.
      </div>
    </div>
  );
}
