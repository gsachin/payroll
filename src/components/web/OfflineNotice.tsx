"use client";

import { useOnlineStatus } from "./use-online";

export function OfflineNotice() {
  const online = useOnlineStatus();
  if (online) return null;
  return (
    <div
      role="status"
      className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900"
    >
      You are offline. Changes cannot be saved until the connection returns.
    </div>
  );
}
