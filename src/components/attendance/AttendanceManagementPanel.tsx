"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import type {  Role  } from "@/generated/prisma/enums";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/ToastProvider";
import {
  ATTENDANCE_STATUS_LABELS,
  ATTENDANCE_STATUS_OPTIONS,
  ATTENDANCE_STATUSES,
  type AttendanceStatus,
} from "@/lib/attendance";
import {
  getDailyAttendanceAction,
  saveDailyAttendanceAction,
} from "@/features/attendance/actions";
import type { DailyAttendanceRow } from "@/features/attendance/schemas";

const today = new Date().toISOString().slice(0, 10);

type AttendanceManagementPanelProps = {
  currentUser: { id: string; role: Role; organizationId?: string | null };
};

type ClientOption = { value: string; label: string };
type ProjectOption = { id: string; name: string; clientId: string };

const statusColors: Record<AttendanceStatus, string> = {
  PRESENT: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  ABSENT: "bg-red-50 text-red-700 ring-red-200",
  HALF_DAY: "bg-amber-50 text-amber-700 ring-amber-200",
  LEAVE: "bg-cyan-50 text-cyan-700 ring-cyan-200",
  WORK_FROM_HOME: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  HOLIDAY: "bg-slate-100 text-slate-700 ring-slate-200",
};

const statusDots: Record<AttendanceStatus, string> = {
  PRESENT: "bg-emerald-500",
  ABSENT: "bg-red-500",
  HALF_DAY: "bg-amber-500",
  LEAVE: "bg-cyan-500",
  WORK_FROM_HOME: "bg-indigo-500",
  HOLIDAY: "bg-slate-500",
};

const initials = (name: string) =>
  name
    .split(" ")
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

const formatDate = (value: string) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00`));

const getMatchingAssignments = (
  row: DailyAttendanceRow,
  clientFilter: string,
  projectFilter: string,
) => {
  const assignments =
    row.assignments ??
    (row.clientId && row.projectId
      ? [
          {
            clientId: row.clientId,
            clientName: row.clientName ?? "",
            projectId: row.projectId,
            projectName: row.projectName ?? "",
            roleName: row.roleName,
          },
        ]
      : []);

  return assignments.filter(
    (assignment) =>
      (!clientFilter || assignment.clientId === clientFilter) &&
      (!projectFilter || assignment.projectId === projectFilter),
  );
};

export function AttendanceManagementPanel({
  currentUser,
}: AttendanceManagementPanelProps) {
  const [dailyRows, setDailyRows] = useState<DailyAttendanceRow[]>([]);
  const [dailyDate, setDailyDate] = useState(today);
  const [clientFilter, setClientFilter] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<Set<string>>(
    new Set(),
  );
  const [draftStatuses, setDraftStatuses] = useState<
    Record<string, AttendanceStatus | "">
  >({});
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const toast = useToast();

  const canMark =
    currentUser.role === "SUPER_ADMIN" || currentUser.role === "ADMIN";

  useEffect(() => {
    let mounted = true;

    async function loadFilters() {
      try {
        const [clientsResponse, projectsResponse] = await Promise.all([
          fetch("/api/clients"),
          fetch("/api/projects"),
        ]);
        if (!clientsResponse.ok || !projectsResponse.ok) return;

        const clientData = (await clientsResponse.json()) as {
          id: string;
          name: string;
        }[];
        const projectData = (await projectsResponse.json()) as {
          id: string;
          name: string;
          clientId: string;
        }[];
        if (!mounted) return;

        setClients([
          { value: "", label: "All Clients" },
          ...clientData.map((client) => ({
            value: client.id,
            label: client.name,
          })),
        ]);
        setProjects(projectData);
      } catch (error) {
        console.error(error);
      }
    }

    loadFilters();
    return () => {
      mounted = false;
    };
  }, []);

  const projectOptions = [
    { value: "", label: "All Projects" },
    ...projects
      .filter((project) => !clientFilter || project.clientId === clientFilter)
      .map((project) => ({ value: project.id, label: project.name })),
  ];

  const handleClientChange = (value: string) => {
    setClientFilter(value);
    setProjectFilter("");
    setSelectedEmployeeIds(new Set());
    setDraftStatuses({});
  };

  const visibleRows = useMemo(() => {
    return dailyRows.flatMap((row) => {
      const assignment = getMatchingAssignments(
        row,
        clientFilter,
        projectFilter,
      )[0];
      return assignment
        ? [
            {
              ...row,
              clientId: assignment.clientId,
              clientName: assignment.clientName,
              projectId: assignment.projectId,
              projectName: assignment.projectName,
              roleName: assignment.roleName,
            },
          ]
        : [];
    });
  }, [dailyRows, clientFilter, projectFilter]);

  const counts = useMemo(() => {
    const assignedRows = dailyRows.filter(
      (row) =>
        getMatchingAssignments(row, clientFilter, projectFilter).length > 0,
    );
    const result = {
      total: assignedRows.length,
      PRESENT: 0,
      ABSENT: 0,
      HALF_DAY: 0,
      LEAVE: 0,
    };
    assignedRows.forEach((row) => {
      if (row.status === "PRESENT") result.PRESENT += 1;
      if (row.status === "ABSENT") result.ABSENT += 1;
      if (row.status === "HALF_DAY") result.HALF_DAY += 1;
      if (row.status === "LEAVE" || row.status === "HOLIDAY") result.LEAVE += 1;
    });
    return result;
  }, [dailyRows, clientFilter, projectFilter]);

  const loadDailySheet = () => {
    setMessage(null);
    setSelectedEmployeeIds(new Set());
    setDraftStatuses({});
    startTransition(async () => {
      const result = await getDailyAttendanceAction({ date: dailyDate });
      if (result.success) {
        const rows = result.data ?? [];
        setDailyRows(rows);
        setSelectedEmployeeIds(
          new Set(
            rows.filter((row) => row.status).map((row) => row.employeeId),
          ),
        );
      } else setMessage(result.error);
    });
  };

  useEffect(() => {
    if (!canMark) return;
    let cancelled = false;

    async function loadInitialSheet() {
      const result = await getDailyAttendanceAction({ date: dailyDate });
      if (cancelled) return;
      setMessage(null);
      setSelectedEmployeeIds(new Set());
      setDraftStatuses({});
      if (result.success) {
        const rows = result.data ?? [];
        setDailyRows(rows);
        setSelectedEmployeeIds(
          new Set(rows.filter((row) => row.status).map((row) => row.employeeId)),
        );
      } else {
        setMessage(result.error);
      }
    }

    void loadInitialSheet();
    return () => {
      cancelled = true;
    };
  }, [canMark, dailyDate]);

  const updateRow = (
    employeeId: string,
    changes: Partial<DailyAttendanceRow>,
  ) => {
    setDailyRows((current) =>
      current.map((row) =>
        row.employeeId === employeeId ? { ...row, ...changes } : row,
      ),
    );
  };

  const toggleEmployeeSelection = (employeeId: string, checked: boolean) => {
    setSelectedEmployeeIds((current) => {
      const next = new Set(current);
      if (checked) next.add(employeeId);
      else next.delete(employeeId);
      return next;
    });
    setDraftStatuses((current) => ({
      ...current,
      [employeeId]: checked ? "PRESENT" : "",
    }));
  };

  const toggleAllEmployeeSelection = (checked: boolean) => {
    const employeeIds = visibleRows.map((row) => row.employeeId);
    setSelectedEmployeeIds(checked ? new Set(employeeIds) : new Set());
    setDraftStatuses((current) => {
      const next = { ...current };
      employeeIds.forEach((employeeId) => {
        next[employeeId] = checked ? "PRESENT" : "";
      });
      return next;
    });
  };

  const saveAttendance = () => {
    const entries = dailyRows
      .filter(
        (row): row is DailyAttendanceRow & { status: AttendanceStatus } =>
          selectedEmployeeIds.has(row.employeeId) &&
          Boolean(draftStatuses[row.employeeId] || row.status),
      )
      .map((row) => ({
        employeeId: row.employeeId,
        date: dailyDate,
        status: (draftStatuses[row.employeeId] ||
          row.status) as AttendanceStatus,
        notes: row.notes,
      }));

    if (entries.length === 0) {
      const errorMessage = "Select an attendance status for at least one employee.";
      setMessage(errorMessage);
      toast.error(errorMessage);
      return;
    }

    setMessage(null);
    startTransition(async () => {
      try {
        const result = await saveDailyAttendanceAction({
          date: dailyDate,
          entries,
        });
        if (result.success) {
          setMessage("Daily attendance saved.");
          toast.success("Daily attendance saved.");
          loadDailySheet();
        } else {
          setMessage(result.error);
          toast.error(result.error);
        }
      } catch (error) {
        const errorMessage =
          error instanceof Error
            ? error.message
            : "Unable to save daily attendance.";
        setMessage(errorMessage);
        toast.error(errorMessage);
      }
    });
  };

  const exportRows = () => {
    const header = ["Employee", "Employee ID", "Client", "Status", "Remarks"];
    const rows = visibleRows.map((row) => [
      row.employeeName,
      row.employeeId,
      row.organizationName ?? "",
      row.status ? ATTENDANCE_STATUS_LABELS[row.status] : "",
      row.notes ?? "",
    ]);
    const csv = [header, ...rows]
      .map((row) =>
        row.map((value) => `"${value.replaceAll('"', '""')}"`).join(","),
      )
      .join("\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `attendance-${dailyDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (!canMark) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center shadow-card">
        <h1 className="text-2xl font-bold text-slate-900">Attendance</h1>
        <p className="mt-2 text-sm text-slate-600">
          You have view-only access to attendance records.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance Management"
        subtitle="Mark attendance for employees and review the daily sheet."
        titleClassName="text-3xl tracking-normal"
        subtitleClassName="text-sm"
        className="flex-col gap-4 lg:flex-row lg:items-center"
        actions={
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" type="button" onClick={exportRows}>
              Export
            </Button>
            <Button type="button" onClick={saveAttendance} disabled={isPending}>
              {isPending ? "Saving..." : "Save Attendance"}
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <SummaryCard label="Total Employees" value={counts.total} tone="blue" />
        <SummaryCard label="Present" value={counts.PRESENT} tone="green" />
        <SummaryCard label="Absent" value={counts.ABSENT} tone="red" />
        <SummaryCard label="Half Day" value={counts.HALF_DAY} tone="amber" />
        <SummaryCard label="Leave" value={counts.LEAVE} tone="cyan" />
      </div>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-card">
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-200 p-5">
          <div className="min-w-[240px] flex-1">
            <Select
              label="Client"
              name="client"
              variant="filter"
              options={clients}
              value={clientFilter}
              onChange={(event) => handleClientChange(event.target.value)}
            />
          </div>
          <div className="min-w-[240px] flex-1">
            <Select
              label="Project / Site"
              name="project"
              variant="filter"
              options={projectOptions}
              value={projectFilter}
              onChange={(event) => {
                setProjectFilter(event.target.value);
                setSelectedEmployeeIds(new Set());
                setDraftStatuses({});
              }}
            />
          </div>
          <div className="min-w-[180px]">
            <Input
              label="Select Date"
              name="date"
              type="date"
              variant="filter"
              value={dailyDate}
              onChange={(event) => setDailyDate(event.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3">
          <p className="text-sm text-slate-600">
            Showing attendance for{" "}
            <strong className="text-slate-900">{formatDate(dailyDate)}</strong>
          </p>
        </div>

        {message ? (
          <div className="border-b border-slate-200 bg-amber-50 px-5 py-3 text-sm text-amber-800">
            {message}
          </div>
        ) : null}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] border-collapse text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                {clientFilter && projectFilter ? (
                  <th className="w-12 px-4 py-3 text-left font-semibold">
                    <input
                      type="checkbox"
                      aria-label="Select all employees"
                      checked={
                        visibleRows.length > 0 &&
                        visibleRows.every((row) =>
                          selectedEmployeeIds.has(row.employeeId),
                        )
                      }
                      onChange={(event) =>
                        toggleAllEmployeeSelection(event.target.checked)
                      }
                    />
                  </th>
                ) : null}
                <th className="px-4 py-3 text-left font-semibold">Employee</th>
                <th className="px-4 py-3 text-left font-semibold">
                  Employee ID
                </th>
                <th className="px-4 py-3 text-left font-semibold">Client</th>
                <th className="px-4 py-3 text-left font-semibold">Project</th>
                <th className="px-4 py-3 text-left font-semibold">
                  Role / Designation
                </th>
                <th className="px-4 py-3 text-left font-semibold">Status</th>
                <th className="min-w-[190px] px-4 py-3 text-left font-semibold">
                  Remarks
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleRows.map((row) => {
                const effectiveStatus = Object.prototype.hasOwnProperty.call(
                  draftStatuses,
                  row.employeeId,
                )
                  ? draftStatuses[row.employeeId] || undefined
                  : row.status;
                const canEditStatus = Boolean(clientFilter && projectFilter);
                return (
                  <tr key={row.employeeId} className="hover:bg-slate-50">
                    {canEditStatus ? (
                      <td className="px-4 py-4">
                        <input
                          type="checkbox"
                          aria-label={`Select ${row.employeeName}`}
                          checked={selectedEmployeeIds.has(row.employeeId)}
                          onChange={(event) =>
                            toggleEmployeeSelection(
                              row.employeeId,
                              event.target.checked,
                            )
                          }
                        />
                      </td>
                    ) : null}
                    <td className="px-4 py-4 text-slate-900">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-blue-700">
                          {initials(row.employeeName)}
                        </div>
                        <span className="font-semibold">
                          {row.employeeName}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-4 font-mono text-xs text-slate-600">
                      {row.employeeId}
                    </td>
                    <td className="px-4 py-4 text-slate-700">
                      {row.clientName ?? row.organizationName ?? "-"}
                    </td>
                    <td className="px-4 py-4 text-slate-700">
                      {row.projectName ?? "-"}
                    </td>
                    <td className="px-4 py-4 text-slate-700">
                      {row.roleName ?? "-"}
                    </td>
                    <td className="px-4 py-4">
                      {canEditStatus ? (
                        <Select
                          label="Status"
                          name={`status-${row.employeeId}`}
                          variant="filter"
                          options={[
                            { value: "", label: "-" },
                            ...ATTENDANCE_STATUS_OPTIONS,
                          ]}
                          value={effectiveStatus ?? ""}
                          onChange={(event) =>
                            setDraftStatuses((current) => ({
                              ...current,
                              [row.employeeId]: event.target.value as
                                | AttendanceStatus
                                | "",
                            }))
                          }
                        />
                      ) : effectiveStatus ? (
                        <span
                          className={`inline-flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-semibold ring-1 ${statusColors[effectiveStatus]}`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${statusDots[effectiveStatus]}`}
                          />
                          {ATTENDANCE_STATUS_LABELS[effectiveStatus]}
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      <Input
                        value={row.notes ?? ""}
                        placeholder="Add remarks"
                        onChange={(event) =>
                          updateRow(row.employeeId, {
                            notes: event.target.value,
                          })
                        }
                      />
                    </td>
                  </tr>
                );
              })}
              {visibleRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={clientFilter && projectFilter ? 8 : 7}
                    className="px-4 py-12 text-center text-sm text-slate-500"
                  >
                    No employees found for the selected date or filters.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-4 text-xs text-slate-500">
          <div className="flex flex-wrap gap-4">
            {ATTENDANCE_STATUSES.slice(0, 5).map((status) => (
              <span key={status} className="inline-flex items-center gap-2">
                <span
                  className={`h-2 w-2 rounded-full ${statusDots[status]}`}
                />
                {ATTENDANCE_STATUS_LABELS[status]}
              </span>
            ))}
          </div>
          <span>Updated for {formatDate(dailyDate)}</span>
        </div>
      </section>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "blue" | "green" | "red" | "amber" | "cyan";
}) {
  const toneClasses = {
    blue: "bg-blue-50 text-blue-700",
    green: "bg-emerald-50 text-emerald-700",
    red: "bg-red-50 text-red-700",
    amber: "bg-amber-50 text-amber-700",
    cyan: "bg-cyan-50 text-cyan-700",
  };
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-card">
      <div
        className={`mb-3 flex h-9 w-9 items-center justify-center rounded-md text-sm font-bold ${toneClasses[tone]}`}
      >
        {value}
      </div>
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <p className="mt-1 text-lg font-bold text-slate-900">{value}</p>
    </div>
  );
}
