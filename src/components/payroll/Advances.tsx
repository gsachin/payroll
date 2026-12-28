"use client";

import { useEffect, useMemo, useState } from "react";
import Modal from "@/components/common/Modal";
import AdvanceActionsPopover from "@/components/payroll/AdvanceActionsPopover";
import PayrollFilters from "@/components/payroll/PayrollFilters";

type AdvanceStatus = "Not Deducted" | "Partial" | "Repaid";
type FormOption = { id: string; name: string };
type Advance = {
  id: string;
  clientId: string;
  projectId: string;
  employeeId: string;
  date: string;
  amount: number;
  autoDeducted: number;
  reason: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  client: FormOption;
  project: string;
  employee: FormOption & {
    employeeCode?: string | null;
    mobileNumber?: string | null;
  };
  initials: string;
  name: string;
  phone: string;
  projectName: string;
  role: string;
  deducted: number;
  outstanding: number;
  notDeducted: number;
  status: AdvanceStatus;
  lastDeducted: string;
  color: string;
};
type AdvanceRecord = Omit<
  Advance,
  | "project"
  | "initials"
  | "name"
  | "phone"
  | "projectName"
  | "role"
  | "deducted"
  | "outstanding"
  | "notDeducted"
  | "status"
  | "lastDeducted"
  | "color"
> & { project: FormOption };

const formatCurrency = (value: number) => `₹ ${value.toLocaleString("en-IN")}`;
function Icon({
  children,
  className = "h-5 w-5",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
    >
      {children}
    </svg>
  );
}
function SummaryCard({
  label,
  value,
  detail,
  tone,
  children,
}: {
  label: string;
  value: string;
  detail: string;
  tone: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-card">
      <div
        className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full ${tone}`}
      >
        {children}
      </div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500">{label}</p>
        <p className="mt-1 truncate text-xl font-bold text-slate-900">
          {value}
        </p>
        <p className="mt-1 text-xs font-semibold text-slate-600">{detail}</p>
      </div>
    </div>
  );
}

function mapAdvanceRecord(record: AdvanceRecord): Advance {
  const outstanding = Math.max(0, record.amount - record.autoDeducted);
  return {
    ...record,
    project: record.project.name,
    initials: record.employee.name
      .split(" ")
      .map((part) => part[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase(),
    name: record.employee.name,
    phone: record.employee.employeeCode ?? record.employee.mobileNumber ?? "-",
    projectName: record.project.name,
    role: record.reason ?? "-",
    deducted: record.autoDeducted,
    outstanding,
    notDeducted: outstanding,
    status:
      outstanding === 0
        ? "Repaid"
        : record.autoDeducted > 0
          ? "Partial"
          : "Not Deducted",
    lastDeducted: record.autoDeducted > 0 ? record.updatedAt : "-",
    color: "bg-green-100 text-green-700",
  };
}

export default function Advances() {
  const [client, setClient] = useState("");
  const [project, setProject] = useState("");
  const [month, setMonth] = useState("2026-05");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [isAddAdvanceOpen, setIsAddAdvanceOpen] = useState(false);
  const [advanceRows, setAdvanceRows] = useState<Advance[]>([]);
  const [isLoadingAdvances, setIsLoadingAdvances] = useState(true);
  const [advanceError, setAdvanceError] = useState<string | null>(null);
  const [employees, setEmployees] = useState<FormOption[]>([]);
  const [clients, setClients] = useState<FormOption[]>([]);
  const [projects, setProjects] = useState<
    (FormOption & { clientId: string })[]
  >([]);
  const [selectedEmployees, setSelectedEmployees] = useState<string[]>([]);
  const [formClient, setFormClient] = useState("");
  const [formProject, setFormProject] = useState("");
  const [formDate, setFormDate] = useState("2026-05-21");
  const [formAmount, setFormAmount] = useState("");
  const [formReason, setFormReason] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [actionMenu, setActionMenu] = useState<{
    name: string;
    position: { top: number; left: number };
    placement: "above" | "below";
  } | null>(null);
  const [deleteAdvance, setDeleteAdvance] = useState<Advance | null>(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [deleteNotes, setDeleteNotes] = useState("");

  useEffect(() => {
    const handleActionClick = (event: MouseEvent) => {
      const target =
        event.target instanceof Element
          ? event.target.closest<HTMLButtonElement>(
              "button[aria-label^='Actions for']",
            )
          : null;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const menuWidth = 220;
      const placement =
        rect.top >= 300 || window.innerHeight - rect.bottom < 300
          ? "above"
          : "below";
      const top = placement === "above" ? rect.top : rect.bottom;
      const left = Math.max(
        8,
        Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8),
      );
      setActionMenu({
        name:
          target.getAttribute("aria-label")?.replace("Actions for ", "") ??
          "employee",
        position: { top, left },
        placement,
      });
    };
    document.addEventListener("click", handleActionClick);
    return () => document.removeEventListener("click", handleActionClick);
  }, []);

  async function loadAdvances() {
    setIsLoadingAdvances(true);
    try {
      const response = await fetch("/api/advances");
      if (!response.ok) throw new Error("Unable to load advance transactions.");
      const records = (await response.json()) as AdvanceRecord[];
      setAdvanceRows(records.map(mapAdvanceRecord));
      setAdvanceError(null);
    } catch (error) {
      setAdvanceError(
        error instanceof Error
          ? error.message
          : "Unable to load advance transactions.",
      );
    } finally {
      setIsLoadingAdvances(false);
    }
  }

  useEffect(() => {
    let cancelled = false;

    async function loadInitialAdvances() {
      try {
        const response = await fetch("/api/advances");
        if (!response.ok) {
          throw new Error("Unable to load advance transactions.");
        }
        const records = (await response.json()) as AdvanceRecord[];
        if (cancelled) return;
        setAdvanceRows(records.map(mapAdvanceRecord));
        setAdvanceError(null);
      } catch (error) {
        if (!cancelled) {
          setAdvanceError(
            error instanceof Error
              ? error.message
              : "Unable to load advance transactions.",
          );
        }
      } finally {
        if (!cancelled) setIsLoadingAdvances(false);
      }
    }

    void loadInitialAdvances();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isAddAdvanceOpen) return;
    Promise.all([
      fetch("/api/employees"),
      fetch("/api/clients"),
      fetch("/api/projects"),
    ])
      .then(async ([employeesResponse, clientsResponse, projectsResponse]) => {
        if (
          !employeesResponse.ok ||
          !clientsResponse.ok ||
          !projectsResponse.ok
        )
          throw new Error("Unable to load advance options.");
        const employeePayload = (await employeesResponse.json()) as {
          data?: FormOption[];
        };
        setEmployees(employeePayload.data ?? []);
        setClients((await clientsResponse.json()) as FormOption[]);
        setProjects(
          (await projectsResponse.json()) as (FormOption & {
            clientId: string;
          })[],
        );
      })
      .catch(() =>
        setFormError("Unable to load employees, clients, or projects."),
      );
  }, [isAddAdvanceOpen]);

  const resetForm = () => {
    setSelectedEmployees([]);
    setFormClient("");
    setFormProject("");
    setFormDate("2026-05-21");
    setFormAmount("");
    setFormReason("");
    setFormNotes("");
    setFormError(null);
  };
  const closeAddAdvance = () => {
    setIsAddAdvanceOpen(false);
    resetForm();
  };
  async function saveAdvance(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setIsSaving(true);
    try {
      const response = await fetch("/api/advances", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: formClient,
          projectId: formProject,
          employeeIds: selectedEmployees,
          date: formDate,
          amount: Number(formAmount),
          reason: formReason,
          notes: formNotes,
        }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok)
        throw new Error(payload.error ?? "Unable to save advance.");
      await loadAdvances();
      closeAddAdvance();
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to save advance.",
      );
    } finally {
      setIsSaving(false);
    }
  }
  const visibleAdvances = useMemo(
    () =>
      advanceRows.filter((advance) => {
        const outstanding = Math.max(0, advance.amount - advance.autoDeducted);
        const advanceStatus: AdvanceStatus =
          outstanding === 0
            ? "Repaid"
            : advance.autoDeducted > 0
              ? "Partial"
              : "Not Deducted";
        const date = new Date(advance.date);
        const matchesMonth =
          !month ||
          `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}` ===
            month;
        return (
          (!client || advance.clientId === client) &&
          (!project || advance.projectId === project) &&
          matchesMonth &&
          (!status || advanceStatus === status) &&
          (!search ||
            `${advance.employee.name} ${advance.employee.employeeCode ?? ""} ${advance.employee.mobileNumber ?? ""} ${advance.projectName}`
              .toLowerCase()
              .includes(search.toLowerCase()))
        );
      }),
    [advanceRows, client, month, project, search, status],
  );
  function exportAdvances() {
    const csv = [
      "Employee,Project,Date,Amount,Auto Deducted,Outstanding,Status",
      ...visibleAdvances.map((advance) => {
        const outstanding = Math.max(0, advance.amount - advance.autoDeducted);
        return [
          advance.employee.name,
          advance.projectName,
          advance.date,
          advance.amount,
          advance.autoDeducted,
          outstanding,
          outstanding === 0
            ? "Repaid"
            : advance.autoDeducted > 0
              ? "Partial"
              : "Not Deducted",
        ].join(",");
      }),
    ].join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    link.download = "advance-transactions.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }
  const resetPage = () => setPage(1);
  const notifyAction = (action: string, employeeName: string) => {
    setActionMenu(null);
    if (action === "Delete advance") {
      openDeleteAdvance(employeeName);
      return;
    }
    window.alert(
      `${action} for ${employeeName} will be available when advance records are connected.`,
    );
  };
  const openDeleteAdvance = (employeeName: string) => {
    setDeleteAdvance(
      advanceRows.find((advance) => advance.name === employeeName) ?? null,
    );
    setDeleteReason("");
    setDeleteNotes("");
  };
  const closeDeleteAdvance = () => setDeleteAdvance(null);
  return (
    <div className="space-y-5">
      <PayrollFilters
        client={client}
        project={project}
        month={month}
        status={status}
        clientOptions={[
          { value: "", label: "All Clients" },
          ...clients.map((record) => ({
            value: record.id,
            label: record.name,
          })),
        ]}
        projectOptions={[
          { value: "", label: "All Projects" },
          ...projects.map((record) => ({
            value: record.id,
            label: record.name,
          })),
        ]}
        monthOptions={[
          { value: "", label: "All Months" },
          { value: "2026-05", label: "May 2026" },
          { value: "2026-04", label: "Apr 2026" },
        ]}
        statusOptions={[
          { value: "", label: "All Status" },
          { value: "Not Deducted", label: "Not Deducted" },
          { value: "Partial", label: "Partial" },
          { value: "Repaid", label: "Repaid" },
        ]}
        onClientChange={(value) => {
          setClient(value);
          resetPage();
        }}
        onProjectChange={(value) => {
          setProject(value);
          resetPage();
        }}
        onMonthChange={(value) => {
          setMonth(value);
          resetPage();
        }}
        onStatusChange={(value) => {
          setStatus(value);
          resetPage();
        }}
        search={search}
        searchPlaceholder="Search employee..."
        onSearchChange={(value) => {
          setSearch(value);
          resetPage();
        }}
        actions={
          <>
            <button
              type="button"
              className="inline-flex h-[50px] items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-blue-700 hover:bg-blue-50"
            >
              <Icon className="h-4 w-4">
                <path d="M4 5h16l-6 7v5l-4 2v-7L4 5Z" />
              </Icon>
              Filters
            </button>
            <button
              type="button"
              onClick={() => setIsAddAdvanceOpen(true)}
              className="inline-flex h-[50px] items-center gap-2 rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              <span className="text-lg leading-none">+</span>Add Advance
            </button>
          </>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <SummaryCard
          label="Total Advances Given"
          value="₹ 3,20,000"
          detail="This Month"
          tone="bg-blue-100 text-blue-700"
        >
          <Icon>
            <rect x="3" y="6" width="17" height="13" rx="2" />
            <path d="M16 10h5v5h-5a2 2 0 1 1 0-4Z" />
          </Icon>
        </SummaryCard>
        <SummaryCard
          label="Total Deducted (Auto)"
          value="₹ 1,65,000"
          detail="This Month"
          tone="bg-green-100 text-green-700"
        >
          <Icon>
            <path d="M12 3v13m0 0 5-5m-5 5-5-5M4 21h16" />
          </Icon>
        </SummaryCard>
        <SummaryCard
          label="Advance Not Deducted"
          value="₹ 20,000"
          detail="Not recovered"
          tone="bg-orange-100 text-orange-500"
        >
          <Icon>
            <circle cx="12" cy="12" r="8" />
            <path d="M8 12h8" />
          </Icon>
        </SummaryCard>
        <SummaryCard
          label="Employees with Advance"
          value="32"
          detail="This Month"
          tone="bg-purple-100 text-purple-600"
        >
          <Icon>
            <circle cx="9" cy="8" r="3" />
            <path d="M3 20c0-3 2-5 6-5s6 2 6 5m1-8a3 3 0 1 0 0-6m2 14c0-2-1-3-3-4" />
          </Icon>
        </SummaryCard>
        <SummaryCard
          label="Avg. Advance per Employee"
          value="₹ 4,219"
          detail="This Month"
          tone="bg-red-100 text-red-500"
        >
          <Icon>
            <rect x="4" y="5" width="16" height="16" rx="2" />
            <path d="M8 3v4m8-4v4M4 10h16" />
          </Icon>
        </SummaryCard>
      </div>
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-4 sm:px-5">
          <h1 className="text-base font-bold text-slate-900">
            All Advance Transactions
          </h1>
          <button
            type="button"
            onClick={exportAdvances}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50"
          >
            <Icon className="h-4 w-4">
              <path d="M12 3v12m0 0 4-4m-4 4-4-4M5 21h14" />
            </Icon>
            Export
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1150px] border-collapse">
            <thead>
              <tr className="bg-slate-50">
                {[
                  "Employee",
                  "Project",
                  "Advance Date",
                  "Advance Amount (₹)",
                  "Auto Deducted (₹)",
                  "Outstanding (₹)",
                  "Not Deducted (₹)",
                  "Status",
                  "Last Auto Deducted",
                  "Actions",
                ].map((heading) => (
                  <th
                    key={heading}
                    className="border-b border-slate-200 px-4 py-4 text-left text-xs font-semibold text-slate-500"
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleAdvances.map((advance) => (
                <tr
                  key={advance.id}
                  className="border-b border-slate-200 hover:bg-slate-50"
                >
                  <td className="px-4 py-3 text-sm text-slate-700">
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${advance.color}`}
                      >
                        {advance.initials}
                      </span>
                      <span>
                        <strong className="block font-semibold text-slate-900">
                          {advance.name}
                        </strong>
                        <small className="text-xs text-slate-500">
                          {advance.phone}
                        </small>
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm">
                    <strong className="block font-semibold text-slate-900">
                      {advance.project}
                    </strong>
                    <small className="text-xs text-slate-500">
                      {advance.role}
                    </small>
                  </td>
                  <td className="px-4 py-3 text-sm font-semibold text-slate-700">
                    {advance.date}
                  </td>
                  <td className="px-4 py-3 text-sm font-semibold text-slate-700">
                    {formatCurrency(advance.amount)}
                  </td>
                  <td
                    className={`px-4 py-3 text-sm font-bold ${advance.deducted ? "text-green-600" : "text-red-500"}`}
                  >
                    {formatCurrency(advance.deducted)}
                  </td>
                  <td
                    className={`px-4 py-3 text-sm font-bold ${advance.outstanding ? "text-red-500" : "text-green-600"}`}
                  >
                    {formatCurrency(advance.outstanding)}
                  </td>
                  <td
                    className={`px-4 py-3 text-sm font-bold ${advance.notDeducted ? "text-red-500" : "text-slate-700"}`}
                  >
                    {formatCurrency(advance.notDeducted)}
                  </td>
                  <td className="px-4 py-3 text-sm">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${advance.status === "Repaid" ? "bg-green-100 text-green-700" : advance.status === "Partial" ? "bg-orange-100 text-orange-700" : "bg-red-100 text-red-600"}`}
                    >
                      {advance.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm font-semibold text-slate-700">
                    {advance.lastDeducted}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      aria-label={`Actions for ${advance.name}`}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-lg leading-none text-slate-700 hover:bg-slate-50"
                    >
                      ⋮
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-4 text-sm text-slate-600">
          <span>
            Showing{" "}
            <span className="font-semibold">
              {visibleAdvances.length ? 1 : 0}
            </span>{" "}
            to <span className="font-semibold">{visibleAdvances.length}</span>{" "}
            of <span className="font-semibold">32</span> entries
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={page === 1}
              onClick={() => setPage(Math.max(1, page - 1))}
              className="rounded-lg px-3 py-2 font-semibold hover:bg-slate-50 disabled:opacity-40"
            >
              ‹
            </button>
            {[1, 2, 3, 4, 5].map((number) => (
              <button
                key={number}
                type="button"
                onClick={() => setPage(number)}
                className={`h-8 w-8 rounded text-sm font-medium ${page === number ? "bg-blue-600 text-white" : "text-slate-700 hover:bg-slate-100"}`}
              >
                {number}
              </button>
            ))}
            <span className="px-2">...</span>
            <button
              type="button"
              onClick={() => setPage(7)}
              className={`h-8 w-8 rounded text-sm font-medium ${page === 7 ? "bg-blue-600 text-white" : "text-slate-700 hover:bg-slate-100"}`}
            >
              7
            </button>
            <button
              type="button"
              disabled={page === 7}
              onClick={() => setPage(Math.min(7, page + 1))}
              className="rounded-lg px-3 py-2 font-semibold hover:bg-slate-50 disabled:opacity-40"
            >
              ›
            </button>
          </div>
        </div>
      </section>
      <Modal
        open={isAddAdvanceOpen}
        onClose={closeAddAdvance}
        title="Add Advance"
        description="Add a new advance for an employee"
        size="md"
      >
        <form className="space-y-4" onSubmit={saveAdvance}>
          {formError ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
              {formError}
            </p>
          ) : null}
          <div>
            <label
              htmlFor="advanceEmployee"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Employees <span className="text-red-500">*</span>
            </label>
            <div
              id="advanceEmployee"
              className="max-h-32 overflow-y-auto rounded-lg border border-slate-200 p-2"
            >
              {employees.length ? (
                employees.map((employee) => (
                  <label
                    key={employee.id}
                    className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      checked={selectedEmployees.includes(employee.id)}
                      onChange={() =>
                        setSelectedEmployees((current) =>
                          current.includes(employee.id)
                            ? current.filter((id) => id !== employee.id)
                            : [...current, employee.id],
                        )
                      }
                      className="h-4 w-4 rounded border-slate-300 text-blue-600"
                    />
                    {employee.name}
                  </label>
                ))
              ) : (
                <p className="px-2 py-1 text-sm text-slate-500">
                  Loading employees...
                </p>
              )}
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Select one or more employees
            </p>
          </div>
          <div>
            <label
              htmlFor="advanceFormClient"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Client <span className="text-red-500">*</span>
            </label>
            <select
              id="advanceFormClient"
              value={formClient}
              onChange={(event) => {
                setFormClient(event.target.value);
                setFormProject("");
              }}
              required
              className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
            >
              <option value="">Select client</option>
              {clients.map((clientRecord) => (
                <option key={clientRecord.id} value={clientRecord.id}>
                  {clientRecord.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="advanceFormProject"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Project <span className="text-red-500">*</span>
            </label>
            <select
              id="advanceFormProject"
              value={formProject}
              onChange={(event) => setFormProject(event.target.value)}
              required
              className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
            >
              <option value="">Select project</option>
              {projects
                .filter(
                  (projectRecord) =>
                    !formClient || projectRecord.clientId === formClient,
                )
                .map((projectRecord) => (
                  <option key={projectRecord.id} value={projectRecord.id}>
                    {projectRecord.name}
                  </option>
                ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-500">
              Project will be auto-assigned based on employee&apos;s active project
              (if any)
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="advanceDate"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Date of Advance <span className="text-red-500">*</span>
              </label>
              <input
                id="advanceDate"
                type="date"
                value={formDate}
                onChange={(event) => setFormDate(event.target.value)}
                required
                className="h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-700 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              />
            </div>
            <div>
              <label
                htmlFor="advanceAmount"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Advance Amount (₹) <span className="text-red-500">*</span>
              </label>
              <input
                id="advanceAmount"
                type="number"
                min="1"
                value={formAmount}
                onChange={(event) => setFormAmount(event.target.value)}
                placeholder="Enter amount"
                required
                className="h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-700 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Amount is applied to each selected employee
              </p>
            </div>
          </div>
          <div>
            <label
              htmlFor="advanceReason"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Reason
            </label>
            <select
              id="advanceReason"
              value={formReason}
              onChange={(event) => setFormReason(event.target.value)}
              className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
            >
              <option value="">Select reason</option>
              <option>Personal</option>
              <option>Family Function</option>
              <option>Medical Emergency</option>
              <option>Home Repair</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="advanceNotes"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Notes (Optional)
            </label>
            <textarea
              id="advanceNotes"
              rows={2}
              value={formNotes}
              onChange={(event) => setFormNotes(event.target.value)}
              placeholder="Add notes about this advance"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
            />
          </div>
          <div className="flex gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={closeAddAdvance}
              className="h-11 flex-1 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving || selectedEmployees.length === 0}
              className="h-11 flex-1 rounded-lg bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSaving ? "Saving..." : "Save Advance"}
            </button>
          </div>
        </form>
      </Modal>
      <AdvanceActionsPopover
        employeeName={actionMenu?.name ?? "employee"}
        open={actionMenu !== null}
        position={actionMenu?.position ?? null}
        onClose={() => setActionMenu(null)}
        onViewDetails={() =>
          notifyAction("View details", actionMenu?.name ?? "employee")
        }
        onAddAdvance={() => setIsAddAdvanceOpen(true)}
        onEditAdvance={() =>
          notifyAction("Edit advance", actionMenu?.name ?? "employee")
        }
        onSkipDeduction={() =>
          notifyAction("Skip deduction", actionMenu?.name ?? "employee")
        }
        onResumeDeduction={() =>
          notifyAction("Resume deduction", actionMenu?.name ?? "employee")
        }
        onDeleteAdvance={() =>
          notifyAction("Delete advance", actionMenu?.name ?? "employee")
        }
      />
    </div>
  );
}
