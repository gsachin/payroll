import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import type { EmployeeFnfData } from "@/components/employees/profile/profile-types";

type FullAndFinalProps = {
  children?: ReactNode;
  settlement?: EmployeeFnfData;
  onGenerate?: () => void;
  onDownload?: () => void;
};

function formatAmount(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value));
}

function formatPeriod(start: string, end: string) {
  const startDate = new Date(start);
  const endDate = new Date(end);
  if (endDate < startDate) return "0 Days";
  const addMonths = (date: Date, months: number) => {
    const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
    const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    target.setUTCDate(Math.min(date.getUTCDate(), lastDay));
    return target;
  };
  let months = (endDate.getUTCFullYear() - startDate.getUTCFullYear()) * 12
    + endDate.getUTCMonth() - startDate.getUTCMonth();
  let monthAnchor = addMonths(startDate, months);
  if (monthAnchor > endDate) {
    months -= 1;
    monthAnchor = addMonths(startDate, months);
  }
  const days = Math.floor((endDate.getTime() - monthAnchor.getTime()) / 86_400_000);
  const years = Math.floor(months / 12);
  const remainingMonths = months % 12;
  return [
    years ? `${years} ${years === 1 ? "Year" : "Years"}` : null,
    remainingMonths ? `${remainingMonths} ${remainingMonths === 1 ? "Month" : "Months"}` : null,
    days ? `${days} ${days === 1 ? "Day" : "Days"}` : null,
  ].filter(Boolean).join(" ") || "0 Days";
}

function SummaryValue({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string;
  tone?: "default" | "green" | "orange" | "red";
}) {
  const tones = {
    default: "text-slate-900",
    green: "text-emerald-700",
    orange: "text-amber-700",
    red: "text-rose-700",
  };
  return (
    <div className="min-w-0">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`mt-1 text-base font-bold ${tones[tone]}`}>{value}</p>
    </div>
  );
}

export default function FullAndFinal({
  children,
  settlement,
  onGenerate,
  onDownload,
}: FullAndFinalProps) {
  if (!settlement) {
    return children ? (
      <>{children}</>
    ) : (
      <section className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-card">
        Full and final settlement management will be available here.
      </section>
    );
  }

  const dailyRate = (rate: number | null) => rate ?? settlement.dailyRate;
  const payableAttendance = settlement.attendance.filter(
    (record) =>
      record.paymentStatus !== "PAID" &&
      ["PRESENT", "HALF_DAY", "WORK_FROM_HOME"].includes(record.status),
  );
  const payableDays = payableAttendance.reduce(
    (total, record) => total + (record.status === "HALF_DAY" ? 0.5 : 1),
    0,
  );
  const wages = payableAttendance.reduce(
    (total, record) =>
      total + dailyRate(record.costRate) * (record.status === "HALF_DAY" ? 0.5 : 1),
    0,
  );
  const allowances = payableAttendance.reduce(
    (total, record) => total + (record.nightShiftAllowance ?? 0) + (record.otherAllowance ?? 0),
    0,
  );
  const salaryTotal = wages + allowances;
  const outstandingAdvances = settlement.advances.map((advance) => ({
    ...advance,
    outstanding: Math.max(0, advance.amount - advance.autoDeducted),
  }));
  const advanceTotal = outstandingAdvances.reduce((total, advance) => total + advance.outstanding, 0);
  const expenseByMonth = new Map<string, number>();
  for (const record of settlement.attendance) {
    const expense = record.expensesRecoverable ?? 0;
    if (expense <= 0) continue;
    const month = record.date.slice(0, 7);
    expenseByMonth.set(month, (expenseByMonth.get(month) ?? 0) + expense);
  }
  const expenses = [...expenseByMonth.entries()].sort(([left], [right]) => left.localeCompare(right));
  const expenseTotal = expenses.reduce((total, [, amount]) => total + amount, 0);
  const netSettlement = salaryTotal - advanceTotal - expenseTotal;
  const totalDays = settlement.attendance.filter((record) => record.status !== "HOLIDAY").length;
  const presentDays = settlement.attendance.reduce((total, record) => {
    if (record.status === "PRESENT" || record.status === "WORK_FROM_HOME") return total + 1;
    if (record.status === "HALF_DAY") return total + 0.5;
    return total;
  }, 0);
  const leaveDays = settlement.attendance.filter((record) => record.status === "LEAVE").length;
  const absentDays = settlement.attendance.filter((record) => record.status === "ABSENT").length;
  const periodStart = settlement.joiningDate
    ?? settlement.attendance[0]?.date
    ?? settlement.lastWorkingDate;
  const salaryType = settlement.salaryType?.replaceAll("_", " ") || "Daily Wage";

  return (
    <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-card">
      <header className="grid gap-4 border-b border-slate-200 p-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(190px,0.7fr)_auto] lg:items-center lg:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-blue-50 text-blue-700" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="size-7">
              <path d="M5 3.75h10l4 4v12.5H5z" />
              <path d="M15 4v4h4M8 12h8m-8 3h5" />
              <circle cx="17" cy="17" r="4" fill="white" />
              <path d="M17 15v2l1.5 1" />
            </svg>
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">Full &amp; Final Settlement</h2>
            <p className="mt-1 text-xs text-slate-600">
              Calculate final unpaid salary and deduct outstanding advances and shared expenses.
            </p>
          </div>
        </div>
        <div className="border-t border-slate-100 pt-3 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
          <span className="inline-flex rounded-md bg-amber-100 px-2 py-1 text-[11px] font-semibold text-amber-800">
            Pending Settlement
          </span>
          <p className="mt-1.5 text-xs text-slate-600">
            Employee exited on <strong className="text-slate-800">{formatDate(settlement.lastWorkingDate)}</strong>
          </p>
          <p className="mt-1 text-xs text-slate-500">Last working day: {formatDate(settlement.lastWorkingDate)}</p>
        </div>
        <div className="lg:min-w-52">
          <Button type="button" onClick={onGenerate} className="w-full bg-blue-600 hover:bg-blue-700 focus-visible:ring-blue-500">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-4" aria-hidden="true">
              <path d="M12 3v3m0 12v3m9-9h-3M6 12H3m15.36-6.36-2.12 2.12M7.76 16.24l-2.12 2.12m12.72 0-2.12-2.12M7.76 7.76 5.64 5.64" />
              <circle cx="12" cy="12" r="4" />
            </svg>
            Generate Settlement
          </Button>
          <p className="mt-1 text-center text-[10px] text-slate-500">Calculated from attendance, payroll and expenses data.</p>
        </div>
      </header>

      <div className="grid divide-y divide-slate-200 md:grid-cols-3 md:divide-x md:divide-y-0">
        <section className="p-4">
          <h3 className="text-xs font-bold text-slate-900">Settlement Period</h3>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-slate-700">
            <span>{formatDate(periodStart)}</span><span aria-hidden="true">–</span><span>{formatDate(settlement.lastWorkingDate)}</span>
          </div>
          <p className="mt-2 inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700">{formatPeriod(periodStart, settlement.lastWorkingDate)}</p>
        </section>
        <section className="p-4">
          <h3 className="text-xs font-bold text-slate-900">Employment Details</h3>
          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            <p className="text-slate-500">Role: <span className="font-medium text-slate-700">{settlement.role || "—"}</span></p>
            <p className="text-slate-500">Type: <span className="font-medium text-slate-700">{salaryType}</span></p>
            <p className="text-slate-500">Daily Wage: <span className="font-medium text-slate-700">{formatAmount(settlement.dailyRate)}</span></p>
          </div>
        </section>
        <section className="p-4">
          <h3 className="text-xs font-bold text-slate-900">Days Summary</h3>
          <div className="mt-2 grid grid-cols-4 gap-2">
            <SummaryValue label="Total Days" value={formatNumber(totalDays)} />
            <SummaryValue label="Present Days" value={formatNumber(presentDays)} tone="green" />
            <SummaryValue label="Leave Days" value={formatNumber(leaveDays)} tone="orange" />
            <SummaryValue label="Absent Days" value={formatNumber(absentDays)} tone="red" />
          </div>
        </section>
      </div>

      <div className="grid gap-3 border-y border-slate-200 bg-slate-50/50 p-3 lg:grid-cols-3">
        <section className="overflow-hidden rounded-md border border-slate-200 bg-white">
          <header className="flex items-center gap-2 border-b border-slate-100 px-3 py-2.5">
            <span className="grid size-6 place-items-center rounded-full bg-blue-600 text-xs font-bold text-white">1</span>
            <h3 className="text-sm font-bold text-slate-900">Salary / Wages</h3>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[380px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] text-slate-600">
                <tr><th className="px-2.5 py-2 font-semibold">Description</th><th className="px-2.5 py-2 text-right font-semibold">Days</th><th className="px-2.5 py-2 text-right font-semibold">Rate (₹)</th><th className="px-2.5 py-2 text-right font-semibold">Amount (₹)</th></tr>
              </thead>
              <tbody>
                <tr className="border-t border-slate-100">
                  <td className="px-2.5 py-2 text-slate-700">Unpaid Wages</td>
                  <td className="px-2.5 py-2 text-right text-slate-700">{formatNumber(payableDays)}</td>
                  <td className="px-2.5 py-2 text-right text-slate-700">{formatNumber(payableDays ? wages / payableDays : settlement.dailyRate)}</td>
                  <td className="px-2.5 py-2 text-right text-slate-700">{formatNumber(wages)}</td>
                </tr>
                {allowances > 0 ? (
                  <tr className="border-t border-slate-100">
                    <td className="px-2.5 py-2 text-slate-700">Recorded Allowances</td>
                    <td className="px-2.5 py-2 text-right text-slate-700">—</td>
                    <td className="px-2.5 py-2 text-right text-slate-700">—</td>
                    <td className="px-2.5 py-2 text-right text-slate-700">{formatNumber(allowances)}</td>
                  </tr>
                ) : null}
              </tbody>
              <tfoot>
                <tr className="bg-emerald-50 font-bold text-emerald-800">
                  <td className="px-2.5 py-2.5">Total Salary</td><td className="px-2.5 py-2.5 text-right">{formatNumber(payableDays)}</td><td />
                  <td className="px-2.5 py-2.5 text-right">{formatAmount(salaryTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="px-3 pb-2 text-[10px] text-slate-500">Paid attendance is excluded from unpaid wages.</p>
        </section>

        <section className="overflow-hidden rounded-md border border-slate-200 bg-white">
          <header className="flex items-center gap-2 border-b border-slate-100 px-3 py-2.5">
            <span className="grid size-6 place-items-center rounded-full bg-purple-600 text-xs font-bold text-white">2</span>
            <h3 className="text-sm font-bold text-slate-900">Advance</h3>
          </header>
          <div className="max-h-52 min-h-28 overflow-auto">
            <table className="w-full min-w-[290px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] text-slate-600">
                <tr><th className="px-2.5 py-2 font-semibold">Description</th><th className="px-2.5 py-2 text-right font-semibold">Amount (₹)</th></tr>
              </thead>
              <tbody>
                {outstandingAdvances.filter((advance) => advance.outstanding > 0).map((advance) => (
                  <tr key={advance.id} className="border-t border-slate-100">
                    <td className="px-2.5 py-2 text-slate-700">{advance.reason || advance.notes || "Employee Advance"} <span className="text-slate-500">({formatDate(advance.date)})</span></td>
                    <td className="px-2.5 py-2 text-right text-slate-700">{formatAmount(advance.outstanding)}</td>
                  </tr>
                ))}
                {advanceTotal === 0 ? <tr><td colSpan={2} className="px-2.5 py-5 text-center text-slate-500">No outstanding advances.</td></tr> : null}
              </tbody>
              <tfoot>
                <tr className="bg-rose-50 font-bold text-rose-700">
                  <td className="px-2.5 py-2.5">Total Advance</td><td className="px-2.5 py-2.5 text-right">{formatAmount(advanceTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        <section className="overflow-hidden rounded-md border border-slate-200 bg-white">
          <header className="flex items-center gap-2 border-b border-slate-100 px-3 py-2.5">
            <span className="grid size-6 place-items-center rounded-full bg-orange-500 text-xs font-bold text-white">3</span>
            <h3 className="text-sm font-bold text-slate-900">Expenses (Shared)</h3>
          </header>
          <div className="max-h-52 min-h-28 overflow-auto">
            <table className="w-full min-w-[290px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] text-slate-600">
                <tr><th className="px-2.5 py-2 font-semibold">Description</th><th className="px-2.5 py-2 text-right font-semibold">Amount (₹)</th></tr>
              </thead>
              <tbody>
                {expenses.map(([month, amount]) => (
                  <tr key={month} className="border-t border-slate-100">
                    <td className="px-2.5 py-2 text-slate-700">Recoverable Expenses ({new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00.000Z`))})</td>
                    <td className="px-2.5 py-2 text-right text-slate-700">{formatAmount(amount)}</td>
                  </tr>
                ))}
                {expenseTotal === 0 ? <tr><td colSpan={2} className="px-2.5 py-5 text-center text-slate-500">No recoverable expenses.</td></tr> : null}
              </tbody>
              <tfoot>
                <tr className="bg-rose-50 font-bold text-rose-700">
                  <td className="px-2.5 py-2.5">Total Expenses</td><td className="px-2.5 py-2.5 text-right">{formatAmount(expenseTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      </div>

      <section className="m-3 overflow-hidden rounded-md border border-slate-200 bg-white">
        <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
          <span className="grid size-7 place-items-center rounded-full bg-emerald-50 text-emerald-700" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-4"><rect x="5" y="3.5" width="14" height="17" rx="2" /><path d="M8 8h8m-8 4h8m-8 4h5" /></svg>
          </span>
          <h3 className="text-sm font-bold text-slate-900">Final Settlement Summary</h3>
        </header>
        <div className="grid divide-y divide-slate-100 md:grid-cols-4 md:divide-x md:divide-y-0">
          <div className="p-4"><SummaryValue label="Total Salary (A)" value={formatAmount(salaryTotal)} tone="green" /></div>
          <div className="p-4"><SummaryValue label="Total Advance (B)" value={formatAmount(advanceTotal)} tone="red" /></div>
          <div className="p-4"><SummaryValue label="Total Expenses (C)" value={formatAmount(expenseTotal)} tone="red" /></div>
          <div className="bg-emerald-50 p-4">
            <SummaryValue
              label="Net Payable / Receivable (A - B - C)"
              value={formatAmount(Math.abs(netSettlement))}
              tone={netSettlement >= 0 ? "green" : "red"}
            />
            <span className={`mt-2 inline-flex rounded-full px-2 py-1 text-[10px] font-semibold ${netSettlement >= 0 ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>
              {netSettlement >= 0 ? "Payable to Employee" : "Receivable from Employee"}
            </span>
          </div>
        </div>
      </section>

      <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-100 p-3">
        <Button type="button" variant="secondary" onClick={onDownload} className="border-blue-300 text-blue-700 hover:bg-blue-50">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-4" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M5 17v3h14v-3" /></svg>
          Download PDF
        </Button>
        <Button type="button" disabled title="Settlement status tracking is not available yet." className="bg-emerald-700 hover:bg-emerald-800">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-4" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m8 12 2.5 2.5L16 9" /></svg>
          Mark as Settled
        </Button>
      </footer>
    </section>
  );
}
