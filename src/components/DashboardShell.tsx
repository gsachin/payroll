"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
type Role =
  | "SUPER_ADMIN"
  | "ADMIN"
  | "SUPERVISOR"
  | "EMPLOYEE"
  | "VIEWER"
  | "VIEW_ONLY_ADMIN";
import LogoutButton from "@/components/LogoutButton";

type DashboardShellProps = {
  currentUser: {
    id: string;
    name?: string | null;
    role: Role;
    organizationId?: string | null;
  };
  children: React.ReactNode;
};

type NavItem = {
  title: string;
  href: string;
  icon: React.ReactNode;
  roles: Role[];
  group?: string;
};

type ProfileLink = {
  label: string;
  href: string;
  visible: boolean;
};

const navItems: NavItem[] = [
  {
    title: "Dashboard",
    href: "/dashboard",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        className="h-4 w-4"
      >
        <path d="M3 10.5L12 3l9 7.5v9a1.5 1.5 0 0 1-1.5 1.5H4.5A1.5 1.5 0 0 1 3 19.5v-9Z" />
        <path d="M9 21V12h6v9" />
      </svg>
    ),
    roles: ["SUPER_ADMIN", "ADMIN", "EMPLOYEE", "VIEW_ONLY_ADMIN"],
    group: "Top",
  },
  {
    title: "Employees",
    href: "/dashboard/super-admin/employees",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        className="h-4 w-4"
      >
        <path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M17 3v6" />
      </svg>
    ),
    roles: ["SUPER_ADMIN", "ADMIN"],
    group: "Top",
  },
  {
    title: "Assignment",
    href: "/dashboard/assignments",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        className="h-4 w-4"
      >
        <path d="M4 6h16M4 12h16M4 18h16" />
      </svg>
    ),
    roles: ["SUPER_ADMIN", "ADMIN"],
    group: "WORKFORCE",
  },
  {
    title: "Attendance",
    href: "/attendance",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        className="h-4 w-4"
      >
        <rect x="3" y="5" width="18" height="16" rx="3" />
        <path d="M16 3v4M8 3v4M3 9h18" />
      </svg>
    ),
    roles: ["SUPER_ADMIN", "ADMIN", "EMPLOYEE", "VIEW_ONLY_ADMIN"],
    group: "WORKFORCE",
  },
  // {
  //   title: "Leave Management",
  //   href: "#",
  //   icon: (
  //     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
  //       <path d="M12 3v18" />
  //       <path d="M3 12h18" />
  //     </svg>
  //   ),
  //   roles: ["SUPER_ADMIN", "ADMIN"],
  //   group: "WORKFORCE",
  // },
  // {
  //   title: "Import Employees",
  //   href: "#",
  //   icon: (
  //     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
  //       <path d="M12 3v12" />
  //       <path d="M8 11l4 4 4-4" />
  //       <path d="M4 21h16" />
  //     </svg>
  //   ),
  //   roles: ["SUPER_ADMIN", "ADMIN"],
  //   group: "WORKFORCE",
  // },
  {
    title: "Clients",
    href: "/dashboard/clients",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        className="h-4 w-4"
      >
        <circle cx="12" cy="7" r="4" />
        <path d="M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2" />
      </svg>
    ),
    roles: ["SUPER_ADMIN", "ADMIN"],
    group: "Top",
  },
  {
    title: "Projects",
    href: "/dashboard/projects",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        className="h-4 w-4"
      >
        <path d="M4 19h16" />
        <path d="M7 19V8.5a1.5 1.5 0 0 1 1.5-1.5h7A1.5 1.5 0 0 1 17 8.5V19" />
      </svg>
    ),
    roles: ["SUPER_ADMIN", "ADMIN"],
    group: "Top",
  },
  {
    title: "Roles",
    href: "/dashboard/roles",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        className="h-4 w-4"
      >
        <path d="M12 2 2 7l10 5 10-5-10-5z" />
        <path d="M2 17l10 5 10-5" />
        <path d="M2 12l10 5 10-5" />
      </svg>
    ),
    roles: ["SUPER_ADMIN", "ADMIN"],
    group: "Top",
  },
  // {
  //   title: "Supervisors",
  //   href: "#",
  //   icon: (
  //     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
  //       <path d="M12 12c2.761 0 5-2.239 5-5s-2.239-5-5-5-5 2.239-5 5 2.239 5 5 5z" />
  //       <path d="M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2" />
  //     </svg>
  //   ),
  //   roles: ["SUPER_ADMIN", "ADMIN"],
  //   group: "OPERATIONS",
  // },
  // {
  //   title: "Roles & Designations",
  //   href: "/dashboard/super-admin",
  //   icon: (
  //     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
  //       <path d="M12 12l-3-3 3-3 3 3-3 3z" />
  //       <path d="M12 21V9" />
  //     </svg>
  //   ),
  //   roles: ["SUPER_ADMIN"],
  //   group: "OPERATIONS",
  // },
  // {
  //   title: "Documents",
  //   href: "#",
  //   icon: (
  //     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
  //       <path d="M6 4h12v16H6z" />
  //       <path d="M9 8h6" />
  //     </svg>
  //   ),
  //   roles: ["SUPER_ADMIN", "ADMIN"],
  //   group: "OPERATIONS",
  // },
  {
    title: "Payroll",
    href: "/payroll",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        className="h-5 w-5"
      >
        <path d="M12 3v18" />
        <path d="M8 10h8" />
        <path d="M8 14h8" />
      </svg>
    ),
    roles: ["SUPER_ADMIN", "ADMIN"],
    group: "WORKFORCE",
  },
  // {
  //   title: "Expenses",
  //   href: "#",
  //   icon: (
  //     <svg
  //       viewBox="0 0 24 24"
  //       fill="none"
  //       stroke="currentColor"
  //       strokeWidth="1.8"
  //       className="h-4 w-4"
  //     >
  //       <path d="M4 6h16" />
  //       <path d="M4 12h16" />
  //       <path d="M4 18h16" />
  //     </svg>
  //   ),
  //   roles: ["SUPER_ADMIN", "ADMIN"],
  //   group: "WORKFORCE",
  // },
  {
    title: "Invoices",
    href: "/invoices",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        className="h-4 w-4"
      >
        <path d="M6 3h12v18H6z" />
        <path d="M9 7h6" />
        <path d="M9 11h6" />
      </svg>
    ),
    roles: ["SUPER_ADMIN", "ADMIN"],
    group: "WORKFORCE",
  },
  // {
  //   title: "Payments Received",
  //   href: "#",
  //   icon: (
  //     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
  //       <path d="M12 5v14" />
  //       <path d="M8 9l4 4 4-4" />
  //     </svg>
  //   ),
  //   roles: ["SUPER_ADMIN", "ADMIN"],
  //   group: "FINANCE",
  // },
  // {
  //   title: "Reports & Analytics",
  //   href: "/dashboard",
  //   icon: (
  //     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
  //       <path d="M5 5h14v14H5z" />
  //       <path d="M9 9h6" />
  //       <path d="M9 13h4" />
  //     </svg>
  //   ),
  //   roles: ["SUPER_ADMIN", "ADMIN", "VIEW_ONLY_ADMIN"],
  //   group: "REPORTS",
  // },
  // {
  //   title: "Organization Profile",
  //   href: "/dashboard/organization-settings",
  //   icon: (
  //     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
  //       <path d="M4 19h16" />
  //       <path d="M7 19V8.5a1.5 1.5 0 0 1 1.5-1.5h7A1.5 1.5 0 0 1 17 8.5V19" />
  //     </svg>
  //   ),
  //   roles: ["SUPER_ADMIN", "ADMIN"],
  //   group: "SETTINGS",
  // },
  // {
  //   title: "Users & Permissions",
  //   href: "/dashboard/super-admin",
  //   icon: (
  //     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
  //       <circle cx="12" cy="7" r="4" />
  //       <path d="M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2" />
  //     </svg>
  //   ),
  //   roles: ["SUPER_ADMIN", "ADMIN"],
  //   group: "SETTINGS",
  // },
];

function getInitials(name?: string | null) {
  const safeName = name ?? "";
  return safeName
    .split(" ")
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export default function DashboardShell({
  currentUser,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const accessibleGroups = useMemo(() => {
    return [
      {
        title: "Top",
        items: navItems.filter(
          (item) =>
            item.group === "Top" && item.roles.includes(currentUser.role),
        ),
      },
      {
        title: "WORKFORCE",
        items: navItems.filter(
          (item) =>
            item.group === "WORKFORCE" && item.roles.includes(currentUser.role),
        ),
      },
      // {
      //   title: "OPERATIONS",
      //   items: navItems.filter((item) => item.group === "OPERATIONS" && item.roles.includes(currentUser.role)),
      // },
      // {
      //   title: "FINANCE",
      //   items: navItems.filter((item) => item.group === "FINANCE" && item.roles.includes(currentUser.role)),
      // },
      // {
      //   title: "REPORTS",
      //   items: navItems.filter((item) => item.group === "REPORTS" && item.roles.includes(currentUser.role)),
      // },
      // {
      //   title: "SETTINGS",
      //   items: navItems.filter((item) => item.group === "SETTINGS" && item.roles.includes(currentUser.role)),
      // },
    ];
  }, [currentUser.role]);

  const profileLinks: ProfileLink[] = [
    { label: "My Profile", href: "/dashboard/profile", visible: true },
    {
      label: "Organization Settings",
      href: "/dashboard/organization-settings",
      visible:
        currentUser.role === "SUPER_ADMIN" || currentUser.role === "ADMIN",
    },
    {
      label: "Change Password",
      href: "/dashboard/change-password",
      visible: true,
    },
    { label: "Notifications", href: "/dashboard/notifications", visible: true },
    { label: "Appearance", href: "/dashboard/appearance", visible: true },
    { label: "Language", href: "/dashboard/language", visible: true },
  ];

  const isActive = (href: string) =>
    pathname === href ||
    (href === "/dashboard" && pathname === "/dashboard/super-admin") ||
    (href !== "/dashboard" && pathname.startsWith(href));

  return (
    <div className="min-h-screen bg-slate-50">
      <div className={`bg-slate-950 transition-[width] duration-300 ease-in-out motion-reduce:transition-none lg:fixed lg:inset-y-0 lg:flex lg:flex-col ${sidebarCollapsed ? "lg:w-16" : "lg:w-72"}`}>
        <div
          className={`fixed inset-0 z-20 bg-slate-950/40 transition-opacity lg:hidden ${sidebarOpen ? "opacity-100" : "pointer-events-none opacity-0"}`}
          onClick={() => setSidebarOpen(false)}
        />

        <aside
          className={`fixed inset-y-0 left-0 z-30 w-72 transform overflow-x-hidden overflow-y-auto border-r border-slate-900 bg-slate-950 text-slate-100 transition-[width,transform] duration-300 ease-in-out motion-reduce:transition-none lg:translate-x-0 ${sidebarOpen ? "translate-x-0" : "-translate-x-full"} ${sidebarCollapsed ? "lg:w-16" : "lg:w-72"}`}
        >
          <div className={`flex items-start justify-between overflow-hidden border-b border-slate-800 py-2 transition-[padding] duration-300 ease-in-out ${sidebarCollapsed ? "px-2 lg:justify-center" : "px-6"}`}>
            <div className={`overflow-hidden transition-[opacity,width] duration-200 ease-in-out ${sidebarCollapsed ? "w-0 opacity-0" : "w-52 opacity-100"}`}>
              <p className="text-sm font-semibold uppercase tracking-[0.3em] text-sky-300">
                Labour ERP
              </p>
              <p className="text-sm font-semibold text-white">
                Workforce Management
              </p>
            </div>
            <button
              type="button"
              className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-800 text-slate-300 hover:bg-slate-700 lg:hidden"
              aria-label="Close navigation"
              onClick={() => setSidebarOpen(false)}
            >
              <span className="text-lg">×</span>
            </button>
          </div>

          {/* <div className="border-b border-slate-800 px-6 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-800 text-sky-300">
                {getInitials(currentUser.name)}
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-100">{currentUser.name}</p>
                <p className="text-xs text-slate-400">{currentUser.role.replace("_", " ")}</p>
              </div>
            </div>
          </div> */}

          <nav className={`py-5 transition-[padding] duration-300 ease-in-out ${sidebarCollapsed ? "px-2" : "px-4"}`}>
            {accessibleGroups.map((group) => (
              <div key={group.title} className="mb-6">
                {group.title !== "Top" && (
                  <p className={`overflow-hidden px-3 text-xs font-semibold uppercase tracking-[0.24em] text-slate-400 transition-[max-height,margin,opacity] duration-200 ease-in-out ${sidebarCollapsed ? "mb-0 max-h-0 opacity-0" : "mb-3 max-h-5 opacity-100"}`}>
                    {group.title}
                  </p>
                )}
                <div className="space-y-1">
                  {group.items.map((item) => (
                    <Link
                      key={`${item.group}-${item.title}`}
                      href={item.href}
                      title={sidebarCollapsed ? item.title : undefined}
                      aria-label={sidebarCollapsed ? item.title : undefined}
                      className={`group flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-all duration-300 ease-in-out ${sidebarCollapsed ? "justify-center px-0" : ""} ${
                        isActive(item.href)
                          ? "bg-sky-500 text-white shadow-xl shadow-sky-500/20"
                          : "text-slate-200 hover:bg-slate-900"
                      }`}
                    >
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-2xl ${isActive(item.href) ? "bg-sky-500 text-white" : "bg-slate-800 text-slate-300"}`}
                      >
                        {item.icon}
                      </span>
                      <span className={`overflow-hidden whitespace-nowrap transition-[opacity,width] duration-200 ease-in-out ${sidebarCollapsed ? "w-0 opacity-0" : "w-auto opacity-100"}`}>{item.title}</span>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </nav>
          <div className="mt-auto border-t border-slate-800 px-4 py-4">
            <button
              type="button"
              onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
              aria-label={sidebarCollapsed ? "Expand navigation" : "Collapse navigation"}
              title={sidebarCollapsed ? "Expand navigation" : "Collapse navigation"}
              className={`flex w-full items-center justify-between rounded-3xl border border-slate-800 bg-slate-900/80 px-4 py-3 text-sm font-semibold text-slate-200 transition-all duration-300 ease-in-out hover:border-slate-700 hover:bg-slate-800 ${sidebarCollapsed ? "justify-center px-0" : ""}`}
            >
              <span className={`flex items-center gap-2 transition-[gap] duration-300 ease-in-out ${sidebarCollapsed ? "gap-0" : ""}`}>
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="h-4 w-4 text-slate-300"
                >
                  <path d={sidebarCollapsed ? "m9 6 6 6-6 6" : "M15 6 9 12l6 6"} />
                </svg>
                <span className={`overflow-hidden whitespace-nowrap transition-[opacity,width] duration-200 ease-in-out ${sidebarCollapsed ? "w-0 opacity-0" : "w-auto opacity-100"}`}>{sidebarCollapsed ? "Expand" : "Collapse"}</span>
              </span>
              <span className={`overflow-hidden whitespace-nowrap text-slate-400 transition-[opacity,width] duration-200 ease-in-out ${sidebarCollapsed ? "w-0 opacity-0" : "w-auto opacity-100"}`}>⌃</span>
            </button>
          </div>
        </aside>
      </div>

      <div className={`transition-[padding] duration-300 ease-in-out motion-reduce:transition-none ${sidebarCollapsed ? "lg:pl-16" : "lg:pl-72"}`}>
        <header className="sticky top-0 z-100 border-b border-slate-200 bg-white/95 backdrop-blur-xl">
          <div className="mx-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600"
                onClick={() => {
                  if (window.matchMedia("(min-width: 1024px)").matches) {
                    setSidebarCollapsed((collapsed) => !collapsed);
                  } else {
                    setSidebarOpen(true);
                  }
                }}
                aria-label={sidebarCollapsed ? "Open navigation" : "Toggle navigation"}
                title={sidebarCollapsed ? "Open navigation" : "Toggle navigation"}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="h-5 w-5"
                >
                  <path d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
              <div className="flex min-w-0 items-center gap-2">
                <svg viewBox="0 0 40 40" role="img" aria-label="ABC Labour Services logo" className="h-8 w-8 shrink-0">
                  <path d="M3 16 20 5l17 11v19H3V16Z" fill="#1d4ed8" />
                  <path d="M3 16 20 5l17 11-17-3L3 16Z" fill="#dc2626" />
                  <path d="M10 20h6v15h-6zm14 0h6v15h-6z" fill="#fff" />
                  <path d="M18 24h4v11h-4z" fill="#93c5fd" />
                </svg>
                <span className="truncate text-xs font-bold text-slate-800 sm:text-sm">ABC Labour Services Pvt. Ltd.</span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {/* <div className="hidden sm:flex rounded-2xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                <span className="font-semibold text-slate-900">{currentUser.name}</span>
                <span className="mx-2 text-slate-400">•</span>
                <span>{currentUser.role.replace("_", " ")}</span>
              </div> */}

              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  className="inline-flex items-center gap-3 rounded-lg bg-white px-2 py-1 text-sm font-medium text-slate-700 hover:border-slate-300"
                  onClick={() => setMenuOpen((value) => !value)}
                  aria-expanded={menuOpen}
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-700">
                    {getInitials(currentUser.name)}
                  </span>
                  <span className="hidden sm:inline-flex flex-col text-left">
                    <span className="text-sm font-semibold text-slate-900">
                      {currentUser.name}
                    </span>
                  </span>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    className="h-4 w-4 text-slate-500"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>

                <div
                  className={`absolute right-0 mt-2 w-72 overflow-hidden rounded-lg border border-slate-200 bg-white card-shadow shadow-slate-900/5 transition-all ${
                    menuOpen
                      ? "opacity-100 scale-100"
                      : "pointer-events-none opacity-0 scale-95"
                  }`}
                >
                  <div className="border-b border-slate-200 px-4 py-4">
                    <p className="text-sm font-semibold text-slate-900">
                      Signed in as
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                      {currentUser.name}
                    </p>
                    <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
                      {currentUser.role.replace("_", " ")}
                    </p>
                  </div>
                  <div className="space-y-1 px-3 py-2">
                    {profileLinks
                      .filter((item) => item.visible)
                      .map((link) => (
                        <Link
                          key={link.href}
                          href={link.href}
                          className="block rounded-2xl px-3 py-3 text-sm text-slate-700 transition hover:bg-slate-100"
                          onClick={() => setMenuOpen(false)}
                        >
                          {link.label}
                        </Link>
                      ))}
                  </div>
                  <div className="border-t border-slate-200 px-3 py-3">
                    <LogoutButton />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto px-4 py-8 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
