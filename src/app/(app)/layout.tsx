import Link from "next/link";

import { logoutAction } from "@/app/actions/auth";
import { SubmitButton } from "@/components/web/SubmitButton";
import { OfflineNotice } from "@/components/web/OfflineNotice";
import { requirePageSession } from "@/server/web/page-context";

const NAV_ITEMS = [
  { href: "/settings", label: "Settings", roles: null },
  { href: "/people", label: "People", roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"] },
  { href: "/clients", label: "Clients", roles: ["SUPER_ADMIN", "ADMIN", "VIEWER"] },
  { href: "/projects", label: "Projects", roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"] },
  { href: "/roles", label: "Roles", roles: ["SUPER_ADMIN", "ADMIN"] },
  { href: "/placements", label: "Placements", roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR"] },
  { href: "/attendance", label: "Attendance", roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR"] },
  { href: "/attendance/report", label: "Attendance report", roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"] },
  { href: "/payroll", label: "Payroll", roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"] },
  { href: "/advances", label: "Advances", roles: ["SUPER_ADMIN", "ADMIN"] },
  { href: "/invoices", label: "Invoices", roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"] },
  { href: "/requests", label: "Requests", roles: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE"] },
  { href: "/policy", label: "Policy", roles: ["SUPER_ADMIN", "ADMIN"] },
  { href: "/leave-types", label: "Leave types", roles: ["SUPER_ADMIN", "ADMIN"] },
  { href: "/audit", label: "Audit log", roles: ["SUPER_ADMIN", "ADMIN"] },
  { href: "/me/attendance", label: "My attendance", roles: ["EMPLOYEE"] },
  { href: "/me/timesheet", label: "My timesheet", roles: ["EMPLOYEE"] },
  { href: "/me/advances", label: "My advances", roles: ["EMPLOYEE"] },
  { href: "/me/payslips", label: "My payslips", roles: ["EMPLOYEE"] },
  { href: "/me/leave", label: "My leave", roles: ["EMPLOYEE"] },
  { href: "/me/expenses", label: "My expenses", roles: ["EMPLOYEE"] },
  { href: "/me/profile", label: "My profile", roles: ["EMPLOYEE"] },
] as const;

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { session } = await requirePageSession();
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <div>
            <Link href="/settings" className="text-lg font-bold text-slate-900">
              ERP Workspace
            </Link>
            <p className="text-xs text-slate-500">
              {session.actor.fullName} · {session.actor.role}
            </p>
          </div>
          <form action={logoutAction}>
            <SubmitButton pendingLabel="Signing out...">Sign out</SubmitButton>
          </form>
        </div>
        <nav
          aria-label="Primary"
          className="mx-auto flex max-w-6xl flex-wrap gap-1 px-4 pb-3"
        >
          {NAV_ITEMS.filter(
            (item) =>
              item.roles === null ||
              (item.roles as readonly string[]).includes(session.actor.role),
          ).map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-indigo-700"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8">
        <OfflineNotice />
        {children}
      </main>
    </div>
  );
}
