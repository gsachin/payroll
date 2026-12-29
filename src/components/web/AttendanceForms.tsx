"use client";

import { useActionState } from "react";

import {
  correctDayAction,
  exportAttendanceAction,
  markAttendanceAction,
} from "@/app/actions/attendance";
import { IDLE_FORM_STATE, type FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/web/SubmitButton";
import { FormMessage } from "@/components/web/states";

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200";
const labelClass = "mb-1 block text-sm font-medium text-slate-700";

const ATTENDANCE_STATUSES = [
  "PRESENT",
  "HALF_DAY",
  "WFH",
  "LEAVE",
  "ABSENT",
  "HOLIDAY",
  "WEEKLY_OFF",
] as const;

export type RosterFormRow = {
  placementId: string;
  name: string;
  status?: string;
  isNightShift: boolean;
  version: number;
  expected: boolean;
};

export function MarkAttendanceForm({
  projectId,
  date,
  locked,
  rows,
}: {
  projectId: string;
  date: string;
  locked: boolean;
  rows: readonly RosterFormRow[];
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    markAttendanceAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Attendance batch processed." />
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="date" value={date} />
      {locked ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          This date is inside a locked pay period. An administrator can
          override it with a step-up PIN.
        </p>
      ) : null}
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2">Employee</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Shift</th>
              <th className="px-3 py-2">Saved version</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.placementId} className="border-t border-slate-100">
                <td className="px-3 py-2 font-medium">
                  {row.name || row.placementId}
                  <input
                    type="hidden"
                    name="placementId"
                    value={row.placementId}
                  />
                  <input
                    type="hidden"
                    name="baseVersion"
                    value={row.version}
                  />
                </td>
                <td className="px-3 py-2">
                  <select
                    name="status"
                    defaultValue={
                      row.status ?? (row.expected ? "PRESENT" : "WEEKLY_OFF")
                    }
                    className={inputClass}
                  >
                    {ATTENDANCE_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-3 py-2">
                  <select
                    name="isNightShift"
                    defaultValue={row.isNightShift ? "true" : "false"}
                    className={inputClass}
                  >
                    <option value="false">Day</option>
                    <option value="true">Night</option>
                  </select>
                </td>
                <td className="px-3 py-2 text-slate-600">{row.version}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="max-w-xs">
        <label htmlFor="markPin" className={labelClass}>
          Step-up PIN (locked period only)
        </label>
        <input
          id="markPin"
          name="pin"
          inputMode="numeric"
          maxLength={4}
          className={inputClass}
        />
      </div>
      <SubmitButton pendingLabel="Saving attendance...">
        Save attendance
      </SubmitButton>
    </form>
  );
}

export function CorrectDayForm({
  day,
}: {
  day: {
    id: string;
    status: string;
    isNightShift: boolean;
    version: number;
  };
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    correctDayAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Attendance day corrected." />
      <input type="hidden" name="id" value={day.id} />
      <input type="hidden" name="version" value={day.version} />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="correctStatus" className={labelClass}>
            New status
          </label>
          <select
            id="correctStatus"
            name="status"
            defaultValue={day.status}
            className={inputClass}
          >
            {ATTENDANCE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="correctShift" className={labelClass}>
            Shift
          </label>
          <select
            id="correctShift"
            name="isNightShift"
            defaultValue={day.isNightShift ? "true" : "false"}
            className={inputClass}
          >
            <option value="false">Day</option>
            <option value="true">Night</option>
          </select>
        </div>
        <div className="md:col-span-2">
          <label htmlFor="correctReason" className={labelClass}>
            Reason
          </label>
          <textarea
            id="correctReason"
            name="reason"
            required
            rows={2}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="correctPin" className={labelClass}>
            Step-up PIN (locked period only)
          </label>
          <input
            id="correctPin"
            name="pin"
            inputMode="numeric"
            maxLength={4}
            className={inputClass}
          />
        </div>
      </div>
      <SubmitButton pendingLabel="Correcting day...">
        Save correction
      </SubmitButton>
    </form>
  );
}

export function AttendanceExportForm({
  defaultMonth,
  projects,
}: {
  defaultMonth: string;
  projects: readonly { id: string; name: string }[];
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    exportAttendanceAction,
    IDLE_FORM_STATE,
  );
  const result =
    state.status === "success"
      ? (state.data as { fileId?: string; status?: string })
      : null;
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Attendance export ready." />
      {result?.fileId ? (
        <p className="text-sm text-slate-700">
          Export file: <span className="font-mono">{result.fileId}</span> (
          {result.status})
        </p>
      ) : null}
      <div className="grid gap-4 md:grid-cols-3">
        <div>
          <label htmlFor="exportAttendanceMonth" className={labelClass}>
            Month
          </label>
          <input
            id="exportAttendanceMonth"
            name="month"
            type="month"
            required
            defaultValue={defaultMonth}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="exportAttendanceProject" className={labelClass}>
            Project
          </label>
          <select
            id="exportAttendanceProject"
            name="projectId"
            defaultValue=""
            className={inputClass}
          >
            <option value="">All projects</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </div>
        <div className="self-end">
          <SubmitButton pendingLabel="Exporting...">Export CSV</SubmitButton>
        </div>
      </div>
    </form>
  );
}
