"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Modal from "@/components/common/Modal";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/ToastProvider";
import FullAndFinal from "@/components/payroll/FullAndFinal";
import type { EmployeeFnfData } from "./profile-types";

const exitReasons = [
  { value: "RESIGNATION", label: "Resignation" },
  { value: "RETIREMENT", label: "Retirement" },
  { value: "TERMINATION", label: "Termination" },
  { value: "CONTRACT_END", label: "Contract End" },
  { value: "OTHER", label: "Other" },
];

function getTodayDate() {
  const today = new Date();
  const localDate = new Date(today.getTime() - today.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 10);
}

export default function FnfTab({
  employeeId,
  employeeName,
  employeeCode,
  lastWorkingDate,
  isInactive,
  fnfData,
}: {
  employeeId: string;
  employeeName: string;
  employeeCode: string | null;
  lastWorkingDate: string | null;
  isInactive: boolean;
  fnfData: EmployeeFnfData | null;
}) {
  const [isExitModalOpen, setIsExitModalOpen] = useState(false);
  const [exitDate, setExitDate] = useState(lastWorkingDate?.slice(0, 10) ?? getTodayDate());
  const [reason, setReason] = useState("RESIGNATION");
  const [notes, setNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const toast = useToast();
  const router = useRouter();

  const recordExit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    try {
      const response = await fetch(`/api/employees/${encodeURIComponent(employeeId)}/exit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lastWorkingDate: exitDate, reason, notes }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Unable to record employee exit.");

      setIsExitModalOpen(false);
      toast.success(`Employee ${employeeName} marked inactive.`);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to record employee exit.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      {lastWorkingDate ? (
        fnfData ? (
          <FullAndFinal
            settlement={fnfData}
            onGenerate={() => router.refresh()}
            onDownload={() => window.print()}
          />
        ) : (
          <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="text-base font-bold text-slate-900">Full &amp; Final Settlement</h2>
            <p className="mt-3 text-sm text-slate-700">Employee exit recorded.</p>
            <p className="mt-1 text-sm text-slate-500">Last Working Date: {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(lastWorkingDate))}</p>
            {isInactive ? <p className="mt-2 inline-flex rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">Inactive</p> : null}
          </section>
        )
      ) : (
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-card">
      <header className="flex items-center gap-4 border-b border-slate-200 px-5 py-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-blue-50 text-blue-700">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            className="size-7"
            aria-hidden="true"
          >
            <path d="M7 3.75h7l5 5v7.5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-10a2.5 2.5 0 0 1 2-2.5Z" />
            <path d="M14 4v5h5M8.5 12h4m-4 3h3" />
            <circle cx="16.5" cy="16.5" r="4" fill="white" />
            <path d="M16.5 14.5v2.2l1.4.9" />
          </svg>
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-bold text-slate-900">
            Full &amp; Final Settlement
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Record employee exit details to start the final settlement process.
          </p>
        </div>
      </header>

      <div className="flex min-h-64 flex-col items-center justify-center px-5 py-8 text-center">
        <span className="grid size-16 place-items-center rounded-full bg-amber-100 text-amber-700">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            className="size-8"
            aria-hidden="true"
          >
            <rect x="3.5" y="5" width="16" height="15" rx="2" />
            <path d="M7.5 3v4m8-4v4m-12 2h16" />
            <circle cx="16.5" cy="16.5" r="4" fill="white" />
            <path d="M16.5 14.5v2.2l1.4.9" />
          </svg>
        </span>
        <h3 className="mt-4 text-base font-bold text-slate-900">
          Last Working Date Not Recorded
        </h3>
        <p className="mt-1 max-w-md text-sm text-slate-600">
          Please record the employee&apos;s last working date to calculate final
          salary, outstanding advances and shared expenses.
        </p>
        <Button
          type="button"
          disabled={isInactive}
          onClick={() => setIsExitModalOpen(true)}
          className="mt-4 bg-blue-600 hover:bg-blue-700 focus-visible:ring-blue-500"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            className="size-4"
            aria-hidden="true"
          >
            <rect x="3.5" y="5" width="17" height="15" rx="2" />
            <path d="M7.5 3v4m8-4v4m-12 2h16m-8 2v3m-1.5-1.5h3" />
          </svg>
          Record Employee Exit
        </Button>
      </div>
      </section>
      )}

      <Modal
        open={isExitModalOpen}
        onClose={() => setIsExitModalOpen(false)}
        title="Record Employee Exit"
        description="Record the employee's last working date and exit details to initiate the full and final settlement process."
        headerIcon={
          <span className="grid size-12 place-items-center rounded-full bg-rose-50 text-rose-600">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="size-7" aria-hidden="true">
              <rect x="3.5" y="5" width="17" height="15" rx="2" />
              <path d="M7.5 3v4m8-4v4m-12 2h16m-8 2v3m-1.5-1.5h3" />
            </svg>
          </span>
        }
        size="md"
      >
        <form
          className="space-y-4"
          onSubmit={recordExit}
        >
          <div className="grid grid-cols-[minmax(92px,0.38fr)_minmax(0,1fr)] items-start gap-x-3 gap-y-2.5 sm:grid-cols-[minmax(120px,0.42fr)_minmax(0,1fr)] sm:gap-x-4 sm:gap-y-3">
            <label htmlFor="fnf-employee" className="pt-2 text-xs font-medium text-slate-700 sm:text-sm">
              Employee
            </label>
            <input
              id="fnf-employee"
              value={`${employeeName}${employeeCode ? ` (${employeeCode})` : ""}`}
              readOnly
              className="h-9 w-full min-w-0 rounded-md border border-slate-200 bg-slate-100 px-2 text-xs text-slate-600 sm:h-10 sm:px-3 sm:text-sm"
            />

            <label htmlFor="fnf-last-working-date" className="pt-2 text-xs font-medium text-slate-700 sm:text-sm">
              Last Working Date <span className="text-rose-600">*</span>
            </label>
            <div>
              <input
                id="fnf-last-working-date"
                type="date"
                required
                value={exitDate}
                onChange={(event) => setExitDate(event.target.value)}
                className="h-9 w-full min-w-0 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 sm:h-10 sm:px-3 sm:text-sm"
              />
              <p className="mt-1 text-[10px] leading-tight text-slate-500 sm:mt-1.5 sm:text-xs">
                This will be the final working day for salary calculation.
              </p>
            </div>

            <label htmlFor="fnf-reason" className="pt-2 text-xs font-medium text-slate-700 sm:text-sm">
              Reason for Exit <span className="text-rose-600">*</span>
            </label>
            <Select
              id="fnf-reason"
              name="fnfReason"
              required
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              options={exitReasons}
              className="h-9 min-w-0 rounded-md px-2 py-1.5 text-xs sm:h-10 sm:px-3 sm:py-2.5 sm:text-sm"
            />

            <label htmlFor="fnf-notes" className="pt-2 text-xs font-medium text-slate-700 sm:text-sm">
              Notes (Optional)
            </label>
            <div>
              <textarea
                id="fnf-notes"
                maxLength={500}
                rows={2}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Add any relevant exit notes"
                className="w-full min-w-0 resize-y rounded-md border border-slate-300 px-2 py-1.5 text-xs text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 sm:px-3 sm:py-2 sm:text-sm"
              />
              <p className="text-right text-[10px] text-slate-500 sm:text-xs">{notes.length}/500</p>
            </div>
          </div>

          <section className="rounded-md border border-blue-100 bg-blue-50 px-3 py-2.5 sm:px-4 sm:py-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 sm:text-sm">
              <span className="grid size-5 shrink-0 place-items-center rounded-full bg-blue-600 text-xs text-white" aria-hidden="true">i</span>
              What happens next?
            </div>
            <ol className="mt-1.5 space-y-1.5 text-xs leading-snug text-slate-600 sm:mt-2 sm:space-y-2 sm:text-sm">
              <li className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full border border-blue-500 text-[10px] text-blue-700">1</span><span>Employee status will be updated to Exited.</span></li>
              <li className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full border border-blue-500 text-[10px] text-blue-700">2</span><span>You can generate the full and final settlement.</span></li>
              <li className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full border border-blue-500 text-[10px] text-blue-700">3</span><span>Salary, advances, and shared expenses will be calculated up to the last working date.</span></li>
            </ol>
          </section>

          <footer className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:justify-end sm:pt-4">
            <Button type="button" variant="secondary" disabled={isSaving} onClick={() => setIsExitModalOpen(false)} className="sm:min-w-40">
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving} className="bg-blue-600 hover:bg-blue-700 focus-visible:ring-blue-500 sm:min-w-48">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-4" aria-hidden="true">
                <rect x="3.5" y="5" width="17" height="15" rx="2" />
                <path d="M7.5 3v4m8-4v4m-12 2h16m-8 2v3m-1.5-1.5h3" />
              </svg>
              {isSaving ? "Recording…" : "Record Exit"}
            </Button>
          </footer>
        </form>
      </Modal>
    </>
  );
}