"use client";

import { useEffect } from "react";

import { ErrorState } from "@/components/web/states";

export default function AppError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const message =
    error instanceof Error ? error.message : "An unexpected error occurred.";
  const digest =
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string"
      ? (error as { digest: string }).digest
      : undefined;

  return (
    <div className="space-y-4">
      <ErrorState
        message={message}
        requestId={digest ?? "unavailable"}
      />
      <button
        type="button"
        onClick={() => retry()}
        className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
      >
        Try again
      </button>
    </div>
  );
}
