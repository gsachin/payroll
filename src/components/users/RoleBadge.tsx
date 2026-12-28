"use client";

import {  Role  } from "@/generated/prisma/enums";
import { ROLE_BADGE_STYLES, getRoleLabel } from "@/lib/roles";
import { cn } from "@/lib/utils";

export function RoleBadge({ role }: { role: Role }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset",
        ROLE_BADGE_STYLES[role],
      )}
    >
      {getRoleLabel(role)}
    </span>
  );
}
