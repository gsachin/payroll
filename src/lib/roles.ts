import {  Role  } from "@/generated/prisma/enums";

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: "Super Admin",
  ADMIN: "Admin",
  EMPLOYEE: "Employee",
  VIEW_ONLY_ADMIN: "View Only Admin",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  SUPER_ADMIN: "Full platform access including user management and system settings.",
  ADMIN: "Manage day-to-day operations, content, and team workflows.",
  EMPLOYEE: "Standard workspace access for assigned tasks and collaboration.",
  VIEW_ONLY_ADMIN: "Read-only access to admin dashboards and reports.",
};

export const ROLE_BADGE_STYLES: Record<Role, string> = {
  SUPER_ADMIN: "bg-violet-100 text-violet-800 ring-violet-200",
  ADMIN: "bg-blue-100 text-blue-800 ring-blue-200",
  EMPLOYEE: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  VIEW_ONLY_ADMIN: "bg-amber-100 text-amber-800 ring-amber-200",
};

export const ASSIGNABLE_ROLES: Role[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "EMPLOYEE",
  "VIEW_ONLY_ADMIN",
];

export function getDashboardPath(role: Role): string {
  switch (role) {
    case "SUPER_ADMIN":
      return "/dashboard/super-admin";
    case "ADMIN":
      return "/dashboard/admin";
    case "EMPLOYEE":
      return "/dashboard/employee";
    case "VIEW_ONLY_ADMIN":
      return "/dashboard/view-only";
    default:
      return "/login";
  }
}

export function getRoleLabel(role: Role): string {
  return ROLE_LABELS[role];
}
