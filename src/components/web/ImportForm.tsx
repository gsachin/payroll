"use client";

import Link from "next/link";
import { useActionState } from "react";

import {
  commitImportAction,
  uploadImportAction,
} from "@/app/actions/people";
import {
  IDLE_FORM_STATE,
  type FormState,
  type ImportPreviewView,
  type UploadImportData,
} from "@/app/actions/types";
import { SubmitButton } from "@/components/web/SubmitButton";
import { FormMessage } from "@/components/web/states";

function CommitImportForm({ batchId }: { batchId: string }) {
  const [state, formAction] = useActionState<FormState<ImportPreviewView>, FormData>(
    commitImportAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage
        state={state}
        successMessage="Import committed. The new and updated people are now available."
      />
      <input type="hidden" name="batchId" value={batchId} />
      {state.status === "success" ? (
        <p className="text-sm text-slate-600">
          Created {state.data.createCount}, updated {state.data.updateCount},
          skipped {state.data.skipCount}.{" "}
          <Link href="/people" className="font-semibold text-indigo-700 underline">
            View people
          </Link>
        </p>
      ) : (
        <SubmitButton pendingLabel="Committing...">Commit import</SubmitButton>
      )}
    </form>
  );
}

export function ImportForm() {
  const [state, formAction] = useActionState<
    FormState<UploadImportData>,
    FormData
  >(uploadImportAction, IDLE_FORM_STATE);

  return (
    <div className="space-y-6">
      <form action={formAction} className="space-y-4">
        <FormMessage state={state} successMessage="Import preview ready." />
        <div>
          <label htmlFor="importFile" className="mb-1 block text-sm font-medium">
            People spreadsheet (CSV or XLSX)
          </label>
          <input
            id="importFile"
            name="file"
            type="file"
            accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            required
            className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          />
        </div>
        <SubmitButton pendingLabel="Uploading and previewing...">
          Upload and preview
        </SubmitButton>
      </form>

      {state.status === "success" ? (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <h2 className="text-lg font-semibold">Import preview</h2>
            <p className="text-sm text-slate-600">
              Create {state.data.preview.createCount}, update{" "}
              {state.data.preview.updateCount}, skip {state.data.preview.skipCount}.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Row</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Errors</th>
                </tr>
              </thead>
              <tbody>
                {state.data.preview.rows.map((row) => (
                  <tr key={row.rowNo} className="border-t border-slate-100">
                    <td className="px-3 py-2">{row.rowNo}</td>
                    <td className="px-3 py-2 font-medium">{row.action}</td>
                    <td className="px-3 py-2 text-red-700">
                      {row.errors && row.errors.length > 0
                        ? row.errors
                            .map((issue) => `${issue.path}: ${issue.message}`)
                            .join("; ")
                        : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <CommitImportForm batchId={state.data.preview.batchId} />
        </section>
      ) : null}
    </div>
  );
}
