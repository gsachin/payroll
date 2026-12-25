"use client";

import Link from "next/link";
import { Button } from "@/components/ui/Button";

type StepFooterProps = {
  activeStep: number;
  totalSteps: number;
  canAdvance: boolean;
  canSave: boolean;
  onBack: () => void;
  onNext: () => void;
  isPending: boolean;
};

export function StepFooter({
  activeStep,
  totalSteps,
  canAdvance,
  canSave,
  onBack,
  onNext,
  isPending,
}: StepFooterProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-6 shadow-card [&>button:first-child]:mr-auto [&>a:first-child]:mr-auto">
      {activeStep > 1 && (
        <Button
          type="button"
          variant="secondary"
          onClick={onBack}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Back
        </Button>
      )}

      <Link
        href="/dashboard/super-admin/employees"
        className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
      >
        Cancel
      </Link>

      {activeStep < totalSteps && (
        <Button
          type="button"
          onClick={onNext}
          disabled={!canAdvance}
          variant="secondary"
          className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
            canAdvance
              ? "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              : "border border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed"
          }`}
        >
          Save & Next
        </Button>
      )}

      <Button
        type="submit"
        className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
          canSave
            ? "bg-sky-600 text-white hover:bg-sky-700"
            : "border border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed"
        }`}
        disabled={!canSave || isPending}
      >
        Save Employee
      </Button>
    </div>
  );
}
