"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import ProjectActionsMenu from "@/components/clients/ProjectActionsMenu";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatCard } from "@/components/ui/StatCard";

type ClientRow = {
  id: string;
  name: string;
  contactPersonName: string;
  designation?: string | null;
  phoneNumber: string;
  email: string;
  city?: string | null;
  state?: string | null;
};

type ProjectRecord = {
  id: string;
  clientId: string;
  status: string;
};

type InvoiceRecord = {
  clientId: string;
  invoiceAmount: number;
};

const statusOptions = [
  { value: "", label: "Select Status" },
  { value: "ACTIVE", label: "Active" },
  { value: "INACTIVE", label: "Inactive" },
];

const cityOptions = [
  { value: "", label: "All City" },
  { value: "Mumbai", label: "Mumbai" },
  { value: "Navi Mumbai", label: "Navi Mumbai" },
  { value: "Delhi", label: "Delhi" },
];

export default function ClientManagementList({
  clients,
}: {
  clients: ClientRow[];
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [cityFilter, setCityFilter] = useState("");
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [isLoadingStats, setIsLoadingStats] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadClientStats() {
      try {
        const [projectsResponse, invoicesResponse] = await Promise.all([
          fetch("/api/projects"),
          fetch("/api/invoices"),
        ]);

        if (!projectsResponse.ok || !invoicesResponse.ok) {
          throw new Error("Unable to load client summary data.");
        }

        const [projectData, invoiceData] = await Promise.all([
          projectsResponse.json() as Promise<ProjectRecord[]>,
          invoicesResponse.json() as Promise<InvoiceRecord[]>,
        ]);

        if (!active) return;
        setProjects(projectData);
        setInvoices(invoiceData);
      } catch (error) {
        console.error("Failed to load client summary data:", error);
        if (active) {
          setStatsError("Unable to load client summary data.");
        }
      } finally {
        if (active) setIsLoadingStats(false);
      }
    }

    void loadClientStats();
    return () => {
      active = false;
    };
  }, []);

  const activeClientCount = new Set(
    projects
      .filter((project) => project.status === "ACTIVE")
      .map((project) => project.clientId),
  ).size;
  const totalOutstanding = invoices.reduce(
    (total, invoice) => total + invoice.invoiceAmount,
    0,
  );
  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(amount);

  // Simple filter without useMemo
  const filteredClients = clients.filter((client) => {
    const normalizedSearch = search.trim().toLowerCase();

    const matchesSearch =
      !normalizedSearch ||
      [
        client.name,
        client.contactPersonName,
        client.email,
        client.phoneNumber,
        client.city ?? "",
        client.state ?? "",
      ].some((value) => value.toLowerCase().includes(normalizedSearch));

    const status = "ACTIVE";
    const matchesStatus = !statusFilter || status === statusFilter;
    const matchesCity =
      !cityFilter ||
      (client.city ?? "").toLowerCase() === cityFilter.toLowerCase();

    return matchesSearch && matchesStatus && matchesCity;
  });

  const handleSearchChange = (value: string) => {
    setSearch(value);
  };

  const handleStatusFilterChange = (value: string) => {
    setStatusFilter(value);
  };

  const handleCityFilterChange = (value: string) => {
    setCityFilter(value);
  };

  const initials = (name: string) =>
    name
      .split(" ")
      .map((part) => part[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();

  return (
    <div className="space-y-8">
      <PageHeader
        title="Clients"
        subtitle="Manage all your clients and their projects"
        titleClassName="text-3xl tracking-normal"
        className="items-center"
        actions={
          <Link
            href="/dashboard/clients/add"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
          >
            <span className="text-lg leading-none">＋</span>
            Add Client
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total Clients"
          value={clients.length}
          subtitle="All time"
          iconBgClassName="bg-blue-50"
          iconClassName="text-blue-600"
          icon={
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-full w-full"
            >
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          }
        />
        <StatCard
          title="Active Clients"
          value={isLoadingStats ? "..." : statsError ? "—" : activeClientCount}
          subtitle="With active projects"
          iconBgClassName="bg-emerald-50"
          iconClassName="text-emerald-600"
          icon={
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-full w-full"
            >
              <path d="M3 7h18v13H3zM3 7l2-4h6l2 4" />
              <path d="M8 13h8M8 16h5" strokeLinecap="round" />
            </svg>
          }
        />
        <StatCard
          title="Total Projects"
          value={isLoadingStats ? "..." : statsError ? "—" : projects.length}
          subtitle="Across all clients"
          iconBgClassName="bg-amber-50"
          iconClassName="text-amber-600"
          icon={
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-full w-full"
            >
              <path d="M3 6h7l2 2h9v12H3z" />
              <path d="M3 10h18" />
            </svg>
          }
        />
        <StatCard
          title="Total Outstanding"
          value={
            isLoadingStats
              ? "..."
              : statsError
                ? "—"
                : formatCurrency(totalOutstanding)
          }
          subtitle="No payment records"
          iconBgClassName="bg-violet-50"
          iconClassName="text-violet-600"
          icon={
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-full w-full"
            >
              <path d="M7 5h10M7 9h10M9 5c4 0 6 2 6 4s-2 4-6 4h-2l8 7" />
            </svg>
          }
        />
      </div>
      {statsError ? (
        <p role="alert" className="text-sm text-rose-700">
          {statsError}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-card">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 p-5">
          <div className="flex flex-1 items-center gap-3">
            <Input
              type="search"
              placeholder="Search by name"
              className="h-[50px]"
              containerClassName="flex-1"
              value={search}
              onChange={(event) => handleSearchChange(event.target.value)}
            />
            <Select
              label="Status"
              name="statusFilter"
              variant="filter"
              options={statusOptions}
              value={statusFilter}
              onChange={(event) => handleStatusFilterChange(event.target.value)}
            />
            <Select
              label="All City"
              name="cityFilter"
              variant="filter"
              options={cityOptions}
              value={cityFilter}
              onChange={(event) => handleCityFilterChange(event.target.value)}
            />
          </div>

          <Button variant="secondary" type="button" className="self-stretch">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={1.5}
              stroke="currentColor"
              className="size-4"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3"
              />
            </svg>
            Export
          </Button>
        </div>

        <div className="max-h-[386px] overflow-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="sticky top-0 z-20 bg-slate-50">
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Client Name
                </th>
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Contact Person
                </th>
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Phone
                </th>
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Email
                </th>
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Projects
                </th>
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Outstanding
                </th>
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Status
                </th>
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredClients.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="p-8 text-center text-sm text-slate-500"
                  >
                    No clients match the current search or filter.
                  </td>
                </tr>
              ) : (
                filteredClients.map((client) => (
                  <tr
                    key={client.id}
                    className="h-16 border-b border-slate-200 hover:bg-slate-50"
                  >
                    <td className="px-4 py-3 text-sm text-slate-700">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-700">
                          {initials(client.name)}
                        </div>
                        <div>
                          <Link
                            href={`/dashboard/clients/${client.id}`}
                            className="font-medium text-slate-900 hover:text-blue-700"
                          >
                            {client.name}
                          </Link>
                          <div className="text-xs text-slate-500">
                            {client.city ?? "-"}, {client.state ?? "-"}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-700">
                      <div className="font-medium">
                        {client.contactPersonName}
                      </div>
                      <div className="text-xs text-slate-500">
                        {client.designation ?? ""}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-700">
                      {client.phoneNumber}
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-700">
                      {client.email}
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-700">
                      {projects.filter((project) => project.clientId === client.id).length}
                    </td>
                    <td className="px-4 py-3 text-sm text-red-600">
                      {formatCurrency(
                        invoices
                          .filter((invoice) => invoice.clientId === client.id)
                          .reduce((total, invoice) => total + invoice.invoiceAmount, 0),
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <span className="inline-flex items-center rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">
                        Active
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <div className="flex items-center gap-2">
                        <button className="rounded-md bg-white p-2 text-slate-500 hover:bg-slate-50">
                          👁️
                        </button>
                        <ProjectActionsMenu clientId={client.id} />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="border-t border-slate-200 px-5 py-4 text-sm text-slate-600">
          Showing{" "}
          <span className="font-semibold">
            {filteredClients.length > 0 ? 1 : 0}
          </span>{" "}
          to <span className="font-semibold">{filteredClients.length}</span> of{" "}
          <span className="font-semibold">{filteredClients.length}</span> clients
        </div>
      </div>
    </div>
  );
}
