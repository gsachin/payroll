"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

import { useOnlineStatus } from "./use-online";

export function SubmitButton({
  children,
  pendingLabel = "Saving...",
  className = "",
}: {
  children: ReactNode;
  pendingLabel?: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  const online = useOnlineStatus();
  return (
    <button
      type="submit"
      disabled={pending || !online}
      className={`inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}
