"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
type AttendanceStatus =
  | "PRESENT"
  | "ABSENT"
  | "HALF_DAY"
  | "LEAVE"
  | "WORK_FROM_HOME"
  | "HOLIDAY";
import { Button } from "@/components/ui/Button";

type SuperAdminDashboardReportsProps = {
  currentMonth: string;
  attendance: { date: string; status: AttendanceStatus }[];
  workforceByProject: {
    id: string;
    label: string;
    employeeCount: number;
  }[];
  totalProjectAssignments: number;
  outstandingByClient: { id: string; name: string; amount: number }[];
  totalOutstanding: number;
  recentInvoices: {
    id: string;
    invoiceNumber: string;
    clientName: string;
    projectName: string;
    amount: number;
    invoiceDate: string;
    status: string;
  }[];
  recentAssignments: {
    id: string;
    employeeName: string;
    projectName: string;
    roleName: string;
    assignedAt: string;
  }[];
  lastUpdatedAt: string;
};

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);

const formatDate = (value: string) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));

const formatMonth = (value: string) => {
  const [year, month] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

function ViewAllLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-50"
    >
      View All
    </Link>
  );
}

function PanelHeading({
  title,
  href,
}: {
  title: string;
  href: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-sm font-bold text-slate-900">{title}</h2>
      <ViewAllLink href={href} />
    </div>
  );
}

export function SuperAdminDashboardReports({
  currentMonth,
  attendance,
  workforceByProject,
  totalProjectAssignments,
  outstandingByClient,
  totalOutstanding,
  recentInvoices,
  recentAssignments,
  lastUpdatedAt,
}: SuperAdminDashboardReportsProps) {
  const router = useRouter();
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);

  const monthOptions = useMemo(() => {
    const [year, month] = currentMonth.split("-").map(Number);
    return Array.from({ length: 6 }, (_, offset) => {
      const date = new Date(Date.UTC(year, month - 1 - offset, 1));
      const value = `${date.getUTCFullYear()}-${String(
        date.getUTCMonth() + 1,
      ).padStart(2, "0")}`;
      return { value, label: formatMonth(value) };
    });
  }, [currentMonth]);

  const attendanceSummary = useMemo(() => {
    const monthRecords = attendance.filter(
      (record) => record.date.slice(0, 7) === selectedMonth,
    );
    const present = monthRecords.filter((record) =>
      ["PRESENT", "HALF_DAY", "WORK_FROM_HOME"].includes(record.status),
    ).length;
    const leave = monthRecords.filter(
      (record) => record.status === "LEAVE",
    ).length;
    const absent = monthRecords.filter(
      (record) => record.status === "ABSENT",
    ).length;
    const total = present + leave + absent;

    return {
      present,
      leave,
      absent,
      total,
      rate: total === 0 ? 0 : (present / total) * 100,
    };
  }, [attendance, selectedMonth]);

  const attendanceSegments = [
    {
      label: "Present",
      value: attendanceSummary.present,
      color: "#10b981",
      dotClass: "bg-emerald-500",
    },
    {
      label: "Leave",
      value: attendanceSummary.leave,
      color: "#f59e0b",
      dotClass: "bg-amber-500",
    },
    {
      label: "Absent",
      value: attendanceSummary.absent,
      color: "#ef4444",
      dotClass: "bg-red-500",
    },
  ];
  const chartCircumference = 2 * Math.PI * 54;
  let chartOffset = 0;
  const maxProjectEmployees = Math.max(
    ...workforceByProject.map((project) => project.employeeCount),
    0,
  );

  return (
    <section className="space-y-4" aria-label="Operational reports">
      <div className="grid gap-4 xl:grid-cols-3">
        <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900">
              Attendance Overview{" "}
              <span className="text-xs font-normal text-slate-500">
                ({formatMonth(selectedMonth)})
              </span>
            </h2>
            <label>
              <span className="sr-only">Attendance month</span>
              <select
                value={selectedMonth}
                onChange={(event) => setSelectedMonth(event.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                {monthOptions.map((month) => (
                  <option key={month.value} value={month.value}>
                    {month.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-5 sm:justify-between">
            <div className="relative h-36 w-36 shrink-0">
              <svg
                viewBox="0 0 128 128"
                className="h-full w-full -rotate-90"
                role="img"
                aria-label={`Attendance summary for ${formatMonth(
                  selectedMonth,
                )}: ${attendanceSummary.total} recorded workdays`}
              >
                <circle
                  cx="64"
                  cy="64"
                  r="54"
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="15"
                />
                {attendanceSummary.total > 0 &&
                  attendanceSegments.map((segment) => {
                    const segmentLength =
                      (segment.value / attendanceSummary.total) *
                      chartCircumference;
                    const segmentOffset = chartOffset;
                    chartOffset += segmentLength;

                    return (
                      <circle
                        key={segment.label}
                        cx="64"
                        cy="64"
                        r="54"
                        fill="none"
                        stroke={segment.color}
                        strokeWidth="15"
                        strokeDasharray={`${segmentLength} ${
                          chartCircumference - segmentLength
                        }`}
                        strokeDashoffset={-segmentOffset}
                      />
                    );
                  })}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-xl font-bold text-slate-900">
                  {attendanceSummary.total.toLocaleString("en-IN")}
                </span>
                <span className="text-xs text-slate-500">Total</span>
              </div>
            </div>

            <div className="min-w-[150px] flex-1 space-y-3">
              {attendanceSegments.map((segment) => {
                const percentage =
                  attendanceSummary.total === 0
                    ? 0
                    : (segment.value / attendanceSummary.total) * 100;
                return (
                  <div
                    key={segment.label}
                    className="flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="flex items-center gap-2 text-slate-600">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${segment.dotClass}`}
                      />
                      {segment.label}
                    </span>
                    <span className="whitespace-nowrap font-semibold text-slate-800">
                      {segment.value.toLocaleString("en-IN")} (
                      {percentage.toFixed(1)}%)
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between rounded-lg border border-emerald-100 bg-emerald-50/70 px-3 py-2 text-xs">
            <span className="font-semibold text-emerald-800">
              Attendance Rate
            </span>
            <span className="font-bold text-emerald-800">
              {attendanceSummary.rate.toFixed(2)}%
            </span>
          </div>
          <p className="mt-2 text-[11px] text-slate-400">
            Based on recorded workdays; holidays are excluded.
          </p>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
          <PanelHeading
            title="Employees by Project / Site"
            href="/dashboard/projects"
          />
          <div className="mt-5 space-y-3">
            {workforceByProject.length ? (
              workforceByProject.map((project) => (
                <div key={project.id}>
                  <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
                    <span className="truncate text-slate-700">
                      {project.label}
                    </span>
                    <span className="shrink-0 font-semibold text-slate-800">
                      {project.employeeCount.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-blue-600"
                      style={{
                        width: `${
                          maxProjectEmployees === 0
                            ? 0
                            : (project.employeeCount / maxProjectEmployees) *
                              100
                        }%`,
                      }}
                    />
                  </div>
                </div>
              ))
            ) : (
              <p className="py-8 text-center text-sm text-slate-500">
                No active project assignments yet.
              </p>
            )}
          </div>
          <div className="mt-4 flex justify-between border-t border-slate-100 pt-3 text-xs font-bold text-slate-900">
            <span>Total</span>
            <span>{totalProjectAssignments.toLocaleString("en-IN")}</span>
          </div>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
          <PanelHeading
            title="Top 5 Clients by Outstanding"
            href="/dashboard/clients"
          />
          <p className="mt-1 text-[11px] text-slate-400">
            Based on generated invoices; payments aren&apos;t tracked yet.
          </p>
          <div className="mt-4 space-y-3">
            {outstandingByClient.length ? (
              outstandingByClient.map((client) => (
                <div
                  key={client.id}
                  className="flex items-center justify-between gap-3 text-xs"
                >
                  <span className="truncate text-slate-700">{client.name}</span>
                  <span className="shrink-0 font-semibold text-red-600">
                    {formatCurrency(client.amount)}
                  </span>
                </div>
              ))
            ) : (
              <p className="py-8 text-center text-sm text-slate-500">
                No invoices have been generated yet.
              </p>
            )}
          </div>
          <div className="mt-4 flex justify-between border-t border-slate-100 pt-3 text-xs font-bold text-slate-900">
            <span>Total</span>
            <span className="text-red-600">
              {formatCurrency(totalOutstanding)}
            </span>
          </div>
        </article>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-card">
          <PanelHeading title="Recent Invoices" href="/invoices" />
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-xs">
              <thead className="text-[11px] text-slate-500">
                <tr className="border-b border-slate-100">
                  <th className="py-2 pr-3 font-semibold">Invoice No.</th>
                  <th className="py-2 pr-3 font-semibold">Client</th>
                  <th className="py-2 pr-3 font-semibold">Project / Site</th>
                  <th className="py-2 pr-3 font-semibold">Amount</th>
                  <th className="py-2 pr-3 font-semibold">Date</th>
                  <th className="py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentInvoices.map((invoice) => (
                  <tr key={invoice.id} className="text-slate-700">
                    <td className="whitespace-nowrap py-2.5 pr-3 font-semibold text-blue-700">
                      {invoice.invoiceNumber}
                    </td>
                    <td className="max-w-32 truncate py-2.5 pr-3">
                      {invoice.clientName}
                    </td>
                    <td className="max-w-32 truncate py-2.5 pr-3">
                      {invoice.projectName}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3 font-medium">
                      {formatCurrency(invoice.amount)}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3">
                      {formatDate(invoice.invoiceDate)}
                    </td>
                    <td className="whitespace-nowrap py-2.5">
                      <span className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-700">
                        {invoice.status === "GENERATED"
                          ? "Generated"
                          : invoice.status}
                      </span>
                    </td>
                  </tr>
                ))}
                {!recentInvoices.length && (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 text-center text-sm text-slate-500"
                    >
                      No invoices have been generated yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </article>

        <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-card">
          <PanelHeading
            title="Recent Assignments"
            href="/dashboard/assignments"
          />
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="text-[11px] text-slate-500">
                <tr className="border-b border-slate-100">
                  <th className="py-2 pr-3 font-semibold">Employee</th>
                  <th className="py-2 pr-3 font-semibold">Project / Site</th>
                  <th className="py-2 pr-3 font-semibold">Role / Designation</th>
                  <th className="py-2 font-semibold">Assigned On</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentAssignments.map((assignment) => (
                  <tr key={assignment.id} className="text-slate-700">
                    <td className="whitespace-nowrap py-2 pr-3">
                      <span className="inline-flex items-center gap-2 font-semibold text-slate-800">
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-100 text-[10px] font-bold text-blue-700">
                          {initials(assignment.employeeName)}
                        </span>
                        {assignment.employeeName}
                      </span>
                    </td>
                    <td className="max-w-36 truncate py-2 pr-3">
                      {assignment.projectName}
                    </td>
                    <td className="max-w-32 truncate py-2 pr-3">
                      {assignment.roleName}
                    </td>
                    <td className="whitespace-nowrap py-2">
                      {formatDate(assignment.assignedAt)}
                    </td>
                  </tr>
                ))}
                {!recentAssignments.length && (
                  <tr>
                    <td
                      colSpan={4}
                      className="py-8 text-center text-sm text-slate-500"
                    >
                      No employee assignments have been recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </article>
      </div>

      <footer className="flex flex-col gap-3 rounded-xl border border-blue-100 bg-blue-50/60 p-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-start gap-2 text-xs text-slate-600">
          <span
            className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-blue-500 text-[10px] font-bold text-blue-600"
            aria-hidden="true"
          >
            i
          </span>
          All dates are shown in your local timezone. Dashboard reports use the
          latest records.
        </p>
        <div className="flex items-center justify-end gap-3 text-xs text-slate-500">
          <span className="whitespace-nowrap">
            Last updated:{" "}
            {new Intl.DateTimeFormat("en-IN", {
              day: "2-digit",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            }).format(new Date(lastUpdatedAt))}
          </span>
          <Button
            variant="secondary"
            size="sm"
            className="h-9 w-9 p-0"
            aria-label="Refresh dashboard reports"
            title="Refresh dashboard reports"
            onClick={() => router.refresh()}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-4 w-4"
              aria-hidden="true"
            >
              <path d="M20 7v5h-5M4 17v-5h5" />
              <path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2" />
            </svg>
          </Button>
        </div>
      </footer>
    </section>
  );
}
