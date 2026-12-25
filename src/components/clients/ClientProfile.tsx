"use client";

import { useState } from "react";
import Link from "next/link";
import Tabs from "@/components/common/Tabs";
import ClientActivityTab from "./ClientActivityTab";
import ClientDocumentsTab from "./ClientDocumentsTab";
import ClientInvoicesTab from "./ClientInvoicesTab";
import ClientOverviewTab from "./ClientOverviewTab";
import ClientPaymentsTab from "./ClientPaymentsTab";
import ClientProjectsTab from "./ClientProjectsTab";
import ClientWorkforceTab from "./ClientWorkforceTab";
import type { ClientProfileTabProps } from "./client-profile-types";

const tabs = [
  { id: "overview", label: "Overview" },
  { id: "projects", label: "Projects" },
  { id: "workforce", label: "Workforce" },
  { id: "invoices", label: "Invoices" },
  { id: "payments", label: "Payments" },
  { id: "documents", label: "Documents" },
  { id: "activity", label: "Activity" },
];

export default function ClientProfile({
  client,
  projects,
  workforce,
  invoices,
  activity,
}: ClientProfileTabProps) {
  const [activeTab, setActiveTab] = useState("overview");
  const hasActiveProjects = projects.some(
    (project) => project.status === "ACTIVE",
  );
  const tabProps = { client, projects, workforce, invoices, activity };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs font-medium text-slate-500">
          <Link href="/dashboard" className="hover:text-slate-800">
            Dashboard
          </Link>
          <span className="px-2">/</span>
          <Link href="/dashboard/clients" className="hover:text-slate-800">
            Clients
          </Link>
          <span className="px-2">/</span>
          <span className="text-slate-800">{client.name}</span>
        </p>
        <div className="flex items-center gap-2">
          <Link
            href="/dashboard/clients"
            className="rounded-md border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            ← Back to Clients
          </Link>
          <Link
            href={`/dashboard/clients/${client.id}/projects/add`}
            className="rounded-md bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            + Add Project
          </Link>
          <details className="group relative">
            <summary className="flex cursor-pointer list-none items-center rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
              ⋮
            </summary>
            <div className="absolute right-0 z-20 mt-1 min-w-36 rounded-md border border-slate-200 bg-white p-1 shadow-lg">
              <button
                type="button"
                onClick={() => window.print()}
                className="w-full rounded px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Print Profile
              </button>
            </div>
          </details>
        </div>
      </div>

      <header className="rounded-md border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">{client.name}</h1>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${hasActiveProjects ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
              >
                {hasActiveProjects ? "Active" : "No active projects"}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {client.gstNumber ? (
                <span className="rounded bg-slate-50 px-2.5 py-1 text-xs text-slate-600">
                  GST: {client.gstNumber}
                </span>
              ) : null}
              {client.panNumber ? (
                <span className="rounded bg-slate-50 px-2.5 py-1 text-xs text-slate-600">
                  PAN: {client.panNumber}
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      <Tabs
        tabs={tabs}
        activeTab={activeTab}
        onChange={setActiveTab}
        className="client-profile-tabs"
      />

      {activeTab === "overview" ? (
        <ClientOverviewTab
          {...tabProps}
          onViewTab={(tabId) => setActiveTab(tabId)}
        />
      ) : null}
      {activeTab === "projects" ? (
        <ClientProjectsTab projects={projects} />
      ) : null}
      {activeTab === "workforce" ? (
        <ClientWorkforceTab workforce={workforce} />
      ) : null}
      {activeTab === "invoices" ? (
        <ClientInvoicesTab invoices={invoices} />
      ) : null}
      {activeTab === "payments" ? <ClientPaymentsTab /> : null}
      {activeTab === "documents" ? <ClientDocumentsTab /> : null}
      {activeTab === "activity" ? (
        <ClientActivityTab activity={activity} />
      ) : null}
    </div>
  );
}
