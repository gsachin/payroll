"use client";

import { useActionState } from "react";

import { saveTimesheetAction } from "@/app/actions/attendance";
import { IDLE_FORM_STATE, type FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/web/SubmitButton";
import { FormMessage } from "@/components/web/states";
import type { TimesheetDto } from "@/server/domain/timesheets/timesheetService";

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200";
const labelClass = "mb-1 block text-sm font-medium text-slate-700";

const TIMESHEET_STATUSES = [
  "PRESENT",
  "HALF_DAY",
  "WFH",
  "LEAVE",
  "ABSENT",
  "HOLIDAY",
  "WEEKLY_OFF",
] as const;

export type TimesheetFormDay = {
  workDate: string;
  placementId?: string;
  status: string;
  note?: string;
};

function slots(existing?: TimesheetDto): TimesheetFormDay[] {
  const days = existing?.days ?? [];
  return Array.from({ length: 7 }, (_, index) => {
    const day = days[index];
    return {
      workDate: day?.workDate ?? "",
      placementId: day?.placementId ?? "",
      status: day?.status ?? "PRESENT",
      note: day?.note ?? "",
    };
  });
}

export function TimesheetForm({ existing }: { existing?: TimesheetDto }) {
  const [state, formAction] = useActionState<FormState<TimesheetDto>, FormData>(
    saveTimesheetAction,
    IDLE_FORM_STATE as FormState<TimesheetDto>,
  );
  const rows = slots(existing);
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Timesheet saved." />
      <input type="hidden" name="version" value={existing?.version ?? 0} />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="weekStart" className={labelClass}>
            Week start (Monday)
          </label>
          <input
            id="weekStart"
            name="weekStart"
            type="date"
            required
            defaultValue={existing?.weekStart ?? ""}
            className={inputClass}
          />
        </div>
        <div className="flex items-end">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" name="submit" defaultChecked={false} />
            Submit for approval
          </label>
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2">Work date</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Placement ID (optional)</th>
              <th className="px-3 py-2">Note</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index} className="border-t border-slate-100">
                <td className="px-3 py-2">
                  <input
                    name="workDate"
                    type="date"
                    defaultValue={row.workDate}
                    className={inputClass}
                  />
                </td>
                <td className="px-3 py-2">
                  <select
                    name="status"
                    defaultValue={row.status}
                    className={inputClass}
                  >
                    {TIMESHEET_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-3 py-2">
                  <input
                    name="placementId"
                    defaultValue={row.placementId ?? ""}
                    className={inputClass}
                  />
                </td>
                <td className="px-3 py-2">
                  <input
                    name="note"
                    defaultValue={row.note ?? ""}
                    className={inputClass}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">
        Leave a work date blank to omit that day. A submitted timesheet cannot be
        edited again.
      </p>
      <SubmitButton pendingLabel="Saving timesheet...">
        Save timesheet
      </SubmitButton>
    </form>
  );
}
