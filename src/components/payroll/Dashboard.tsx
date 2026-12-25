"use client";

import PayrollFilters from "@/components/payroll/PayrollFilters";
import PayrollRowActionsMenu from "@/components/payroll/PayrollRowActionsMenu";

export type PayrollStatus = "Pending" | "Paid";
export type PayrollRow = {
  id: string;
  employeeId: string;
  initials: string;
  name: string;
  phone: string;
  project: string;
  projectName: string;
  clientId: string;
  projectId: string;
  role: string;
  rate: string;
  worked: string;
  presentDays: number;
  paidPresentDays: number;
  gross: string;
  advances: string;
  advanceDeduction: string;
  expenses: string;
  expenseDeduction: string;
  net: string;
  status: PayrollStatus;
  color: string;
};

type Option = { value: string; label: string };
type DashboardProps = {
  payrollMonths: Option[];
  client: string;
  project: string;
  month: string;
  status: string;
  clientOptions: Option[];
  projectOptions: Option[];
  filteredRows: PayrollRow[];
  isLoading: boolean;
  payrollError: string | null;
  page: number;
  onClientChange: (value: string) => void;
  onProjectChange: (value: string) => void;
  onMonthChange: (value: string) => void;
  onStatusChange: (value: string) => void;
  onExport: () => void;
  onPageChange: (page: number) => void;
  onPaymentRecorded: () => Promise<void>;
};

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
          ₹ {value}
        </p>
        <p className="mt-1 text-xs text-slate-500">{detail}</p>
      </div>
    </div>
  );
}

export default function Dashboard({
  payrollMonths,
  client,
  project,
  month,
  status,
  clientOptions,
  projectOptions,
  filteredRows,
  isLoading,
  payrollError,
  page,
  onClientChange,
  onProjectChange,
  onMonthChange,
  onStatusChange,
  onExport,
  onPageChange,
  onPaymentRecorded,
}: DashboardProps) {
  const headings = [
    "Employee",
    "Project",
    "Role / Designation",
    "Rate (₹) / Day",
    "Days Worked P / H / A",
    "Gross Earned (₹)",
    "Advances (Outstanding)",
    "Expenses (Recoverable)",
    "Net Payable (₹)",
    "Status",
    "Actions",
  ];
  return (
    <>
      <PayrollFilters
        client={client}
        project={project}
        month={month}
        status={status}
        clientOptions={clientOptions}
        projectOptions={projectOptions}
        monthOptions={payrollMonths}
        statusOptions={[
          { value: "", label: "All Status" },
          { value: "Pending", label: "Pending" },
          { value: "Paid", label: "Paid" },
        ]}
        onClientChange={onClientChange}
        onProjectChange={onProjectChange}
        onMonthChange={onMonthChange}
        onStatusChange={onStatusChange}
        actions={
          <>
            <button
              type="button"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-blue-700 hover:bg-blue-50"
            >
              <Icon className="h-4 w-4">
                <path d="M4 5h16l-6 7v5l-4 2v-7L4 5Z" />
              </Icon>
              Filters
            </button>
            <button
              type="button"
              onClick={onExport}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-blue-700 hover:bg-blue-50"
            >
              <Icon className="h-4 w-4">
                <path d="M12 3v12m0 0 4-4m-4 4-4-4M5 21h14" />
              </Icon>
              Export
            </button>
          </>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          label="Total Earned"
          value="24,85,000"
          detail="Based on attendance"
          tone="bg-green-100 text-green-600"
        >
          <Icon>
            <path d="M4 7h14a3 3 0 0 1 3 3v7H4a2 2 0 0 1-2-2V7h2Z" />
            <path d="M4 7V5h13a2 2 0 0 1 2 2" />
            <circle cx="16" cy="13" r="1" />
          </Icon>
        </SummaryCard>
        <SummaryCard
          label="Advances Given"
          value="3,20,000"
          detail="Outstanding: ₹ 1,85,000"
          tone="bg-orange-100 text-orange-500"
        >
          <Icon>
            <path d="M12 3v13m0 0 5-5m-5 5-5-5M4 21h16" />
          </Icon>
        </SummaryCard>
        <SummaryCard
          label="Recoverable Expenses"
          value="1,15,000"
          detail="Outstanding: ₹ 75,000"
          tone="bg-red-100 text-red-500"
        >
          <Icon>
            <rect x="3" y="6" width="18" height="13" rx="2" />
            <path d="M3 10h18m-6 4h3" />
          </Icon>
        </SummaryCard>
        <SummaryCard
          label="Net Payable"
          value="20,50,000"
          detail="Payable to employees"
          tone="bg-purple-100 text-purple-600"
        >
          <Icon>
            <rect x="5" y="3" width="14" height="18" rx="2" />
            <path d="M8 7h8M8 11h2m4 0h2M8 15h2m4 0h2" />
          </Icon>
        </SummaryCard>
      </div>
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-4 sm:px-5">
          <h1 className="text-base font-bold text-slate-900">
            Employee Payroll Summary
          </h1>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                window.alert(
                  "Payroll processing will be available when payroll records are connected.",
                )
              }
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50"
            >
              Process Payroll
            </button>
            <button
              type="button"
              onClick={() =>
                window.alert(
                  "Bulk payment will be available when payroll records are connected.",
                )
              }
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              Bulk Payment
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1050px] border-collapse">
            <thead>
              <tr className="sticky top-0 z-20 bg-slate-50">
                {headings.map((heading) => (
                  <th
                    key={heading}
                    className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500"
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td
                    colSpan={11}
                    className="p-8 text-center text-sm text-slate-500"
                  >
                    Loading employee payroll data...
                  </td>
                </tr>
              ) : payrollError ? (
                <tr>
                  <td
                    colSpan={11}
                    className="p-8 text-center text-sm text-red-600"
                  >
                    {payrollError}
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-slate-200 hover:bg-slate-50"
                  >
                    <td className="px-4 py-3 text-sm text-slate-700">
                      <div className="flex items-center gap-3">
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${row.color}`}
                        >
                          {row.initials}
                        </span>
                        <span>
                          <strong className="block font-medium text-slate-900">
                            {row.name}
                          </strong>
                          <small className="text-xs text-slate-500">
                            {row.phone}
                          </small>
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-700">
                      <strong className="block font-medium text-slate-900">
                        {row.project}
                      </strong>
                      <small className="text-xs text-slate-500">
                        {row.projectName}
                      </small>
                    </td>
                    <td className="px-4 py-3 text-sm font-semibold text-slate-700">
                      {row.role}
                    </td>
                    <td className="px-4 py-3 text-sm font-semibold text-slate-700">
                      {row.rate}
                    </td>
                    <td className="px-4 py-3 text-center text-sm font-semibold text-slate-700">
                      {row.worked}
                    </td>
                    <td className="px-4 py-3 text-sm font-bold text-green-600">
                      ₹{row.gross}
                    </td>
                    <td className="px-4 py-3 text-sm font-semibold text-slate-700">
                      {row.advances}
                      <small className="block text-xs text-red-500">
                        {row.advanceDeduction}
                      </small>
                    </td>
                    <td className="px-4 py-3 text-sm font-semibold text-slate-700">
                      {row.expenses}
                      <small className="block text-xs text-red-500">
                        {row.expenseDeduction}
                      </small>
                    </td>
                    <td className="px-4 py-3 text-sm font-bold text-green-600">
                      ₹{row.net}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <span
                        className={`rounded-full px-2 py-1 text-xs font-semibold ${row.status === "Paid" ? "bg-green-100 text-green-700" : "bg-orange-100 text-orange-700"}`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <PayrollRowActionsMenu
                        row={row}
                        month={month}
                        onPaymentRecorded={onPaymentRecorded}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-4 text-sm text-slate-600">
          <span>
            Showing <span className="font-semibold">1</span> to{" "}
            <span className="font-semibold">{filteredRows.length}</span> of{" "}
            <span className="font-semibold">50</span> entries
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page === 1}
              onClick={() => onPageChange(Math.max(1, page - 1))}
              className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Previous
            </button>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((number) => (
                <button
                  key={number}
                  type="button"
                  onClick={() => onPageChange(number)}
                  className={`h-8 w-8 rounded text-sm font-medium transition ${page === number ? "bg-blue-600 text-white" : "border border-slate-300 text-slate-700 hover:bg-slate-100"}`}
                >
                  {number}
                </button>
              ))}
              <span className="px-1">...</span>
              <button
                type="button"
                onClick={() => onPageChange(10)}
                className={`h-8 w-8 rounded text-sm font-medium transition ${page === 10 ? "bg-blue-600 text-white" : "border border-slate-300 text-slate-700 hover:bg-slate-100"}`}
              >
                10
              </button>
            </div>
            <button
              type="button"
              disabled={page === 10}
              onClick={() => onPageChange(Math.min(10, page + 1))}
              className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </>
  );
}
