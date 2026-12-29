import type { ReactNode } from "react";

import type { FormState } from "@/app/actions/types";

export function LoadingState({ label = "Loading..." }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm"
    >
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600" />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      {description ? (
        <p className="mx-auto mt-2 max-w-xl text-sm text-slate-600">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function DeniedState({
  title = "Access denied",
  message = "You do not have permission to perform this action.",
}: {
  title?: string;
  message?: string;
}) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-amber-900"
    >
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mt-1 text-sm">{message}</p>
    </div>
  );
}

export function ErrorState({
  title = "Something went wrong",
  message,
  requestId,
}: {
  title?: string;
  message: string;
  requestId?: string;
}) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-900"
    >
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mt-1 text-sm">{message}</p>
      {requestId ? (
        <p className="mt-2 text-xs font-mono text-red-800">
          Request ID: {requestId}
        </p>
      ) : null}
    </div>
  );
}

export function FormMessage({
  state,
  successMessage = "Saved.",
}: {
  state: FormState;
  successMessage?: string;
}) {
  if (state.status === "idle") return null;
  if (state.status === "success") {
    return (
      <div
        role="status"
        className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
      >
        <p>{successMessage}</p>
        <p className="mt-1 text-xs font-mono">Request ID: {state.requestId}</p>
      </div>
    );
  }
  return (
    <div className="space-y-1">
      <ErrorState message={state.error.message} requestId={state.requestId} />
      {state.error.fields && state.error.fields.length > 0 ? (
        <ul className="list-inside list-disc text-sm text-red-700">
          {state.error.fields.map((field) => (
            <li key={`${field.path}-${field.code}`}>
              {field.path}: {field.message}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
