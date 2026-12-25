"use client";

import { useEffect, useMemo, useState } from "react";

type InvoiceStatus = "GENERATED";
type Invoice = {
  id: string;
  invoiceNumber: string;
  billingPeriod: string;
  invoiceDate: string;
  labourCharges: number;
  gstAmount: number;
  invoiceAmount: number;
  status: InvoiceStatus;
  client: { name: string };
  project: { name: string };
};

const formatCurrency = (value: number) => `₹ ${value.toLocaleString("en-IN")}`;
const formatDate = (value: string) =>
  new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
const getMonthValue = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

function SummaryCard({
  tone,
  icon,
  label,
  value,
  change,
}: {
  tone: string;
  icon: string;
  label: string;
  value: string;
  change: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <span
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl ${tone}`}
        >
          {icon}
        </span>
        <div>
          <p className="text-sm text-slate-500">{label}</p>
          <p className="mt-2 text-3xl font-bold text-slate-900">{value}</p>
          <p className="mt-1 text-sm text-slate-500">This Month</p>
          <p className="mt-2 text-sm font-semibold text-emerald-600">
            {change}{" "}
            <span className="font-normal text-slate-400">vs Apr 2026</span>
          </p>
        </div>
      </div>
    </div>
  );
}

export default function InvoicesDashboard() {
  const [search, setSearch] = useState("");
  const [client, setClient] = useState("All Clients");
  const [project, setProject] = useState("All Projects");
  const [invoiceStatus, setInvoiceStatus] = useState("All Status");
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState(() =>
    getMonthValue(new Date()),
  );
  const billingMonths = useMemo(() => {
    const currentDate = new Date();

    return Array.from({ length: 3 }, (_, offset) => {
      const date = new Date(
        currentDate.getFullYear(),
        currentDate.getMonth() - offset,
        1,
      );

      return {
        value: getMonthValue(date),
        label: date.toLocaleString("en-IN", {
          month: "long",
          year: "numeric",
        }),
      };
    });
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function loadInvoices() {
      setIsLoading(true);
      try {
        const response = await fetch(
          `/api/invoices?month=${encodeURIComponent(selectedMonth)}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error("Unable to load invoices.");
        setInvoices((await response.json()) as Invoice[]);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error(error);
        setInvoices([]);
      } finally {
        setIsLoading(false);
      }
    }

    void loadInvoices();
    return () => controller.abort();
  }, [selectedMonth]);

  const clients = [
    "All Clients",
    ...new Set(invoices.map((invoice) => invoice.client.name)),
  ];
  const projects = [
    "All Projects",
    ...new Set(invoices.map((invoice) => invoice.project.name)),
  ];
  const visibleInvoices = useMemo(
    () =>
      invoices.filter((invoice) => {
        const query = search.toLowerCase();
        return (
          (!query ||
            `${invoice.invoiceNumber} ${invoice.client.name} ${invoice.project.name}`
              .toLowerCase()
              .includes(query)) &&
          (client === "All Clients" || invoice.client.name === client) &&
          (project === "All Projects" || invoice.project.name === project) &&
          (invoiceStatus === "All Status" || invoice.status === invoiceStatus)
        );
      }),
    [client, invoiceStatus, invoices, project, search],
  );

  function exportInvoices() {
    const csv = [
      "Invoice,Client,Project,Billing Period,Invoice Date,Labour Charges,GST,Amount,Status",
      ...visibleInvoices.map((invoice) =>
        [
          invoice.invoiceNumber,
          invoice.client.name,
          invoice.project.name,
          invoice.billingPeriod,
          invoice.invoiceDate,
          invoice.labourCharges,
          invoice.gstAmount,
          invoice.invoiceAmount,
          invoice.status,
        ].join(","),
      ),
    ].join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    link.download = "invoices.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  const totalAmount = invoices.reduce(
    (total, invoice) => total + invoice.invoiceAmount,
    0,
  );

  return (
    <div className="invoice-screen space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <SummaryCard
          tone="bg-violet-100 text-violet-600"
          icon="▤"
          label="Total Invoiced"
          value={isLoading ? "Loading..." : formatCurrency(totalAmount)}
          change="Database total"
        />
        <SummaryCard
          tone="bg-amber-100 text-amber-600"
          icon="▣"
          label="Outstanding Amount"
          value={formatCurrency(totalAmount)}
          change="No payment records"
        />
        <SummaryCard
          tone="bg-emerald-100 text-emerald-600"
          icon="✓"
          label="Paid Amount"
          value={formatCurrency(0)}
          change="No payment records"
        />
        <SummaryCard
          tone="bg-red-100 text-red-600"
          icon="!"
          label="Overdue Amount"
          value={formatCurrency(0)}
          change="No overdue status"
        />
        <SummaryCard
          tone="bg-blue-100 text-blue-600"
          icon="▤"
          label="Total Invoices"
          value={String(invoices.length)}
          change={isLoading ? "Loading..." : "Database count"}
        />
      </div>
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1fr_1.5fr_auto_auto]">
          {[
            {
              label: "Select Client",
              value: client,
              setValue: setClient,
              options: clients,
            },
            {
              label: "Select Project",
              value: project,
              setValue: setProject,
              options: projects,
            },
            {
              label: "Status",
              value: invoiceStatus,
              setValue: setInvoiceStatus,
              options: [
                "All Status",
                "GENERATED",
              ],
            },
          ].map((filter) => (
            <label key={filter.label} className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">
                {filter.label}
              </span>
              <select
                value={filter.value}
                onChange={(event) => filter.setValue(event.target.value)}
                className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-500"
              >
                {filter.options.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
            </label>
          ))}
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Billing Month
            </span>
            <select
              value={selectedMonth}
              onChange={(event) => setSelectedMonth(event.target.value)}
              className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-500"
            >
              {billingMonths.map((month) => (
                <option key={month.value} value={month.value}>
                  {month.label}
                </option>
              ))}
            </select>
          </label>
          <label className="relative block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Search
            </span>
            <span className="pointer-events-none absolute left-3 top-[37px] text-slate-400">
              ⌕
            </span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Invoice, client or project..."
              className="h-12 w-full rounded-xl border border-slate-300 pl-8 pr-3 text-sm outline-none placeholder:text-slate-400 focus:border-blue-500"
            />
          </label>
          <button
            type="button"
            className="mt-6 h-12 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            ⚱ Filters
          </button>
          <button
            type="button"
            onClick={exportInvoices}
            className="mt-6 h-12 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            ⇩ Export
          </button>
        </div>
      </section>
      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-4">
          <h2 className="text-lg font-semibold text-slate-900">All Invoices</h2>
          <div className="flex gap-1">
            <button
              type="button"
              className="rounded bg-blue-600 px-3 py-1.5 text-xs text-white"
              aria-label="List view"
            >
              ☷
            </button>
            <button
              type="button"
              className="rounded border border-slate-200 px-3 py-1.5 text-xs text-slate-500"
              aria-label="Grid view"
            >
              ⊞
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left">
            <thead className="bg-slate-50">
              <tr>
                {[
                  "Invoice #",
                  "Client",
                  "Project",
                  "Billing Period",
                  "Invoice Date",
                  "Labour Charges (₹)",
                  "GST (₹)",
                  "Amount (₹)",
                  "Status",
                  "Actions",
                ].map((heading) => (
                  <th
                    key={heading}
                    className="whitespace-nowrap px-4 py-3 text-sm font-semibold text-slate-500"
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleInvoices.map((invoice) => (
                <tr key={invoice.id} className="hover:bg-slate-50">
                  <td className="px-4 py-4 font-medium text-blue-600">
                    {invoice.invoiceNumber}
                  </td>
                  <td className="px-4 py-4 font-medium text-slate-700">
                    {invoice.client.name}
                  </td>
                  <td className="px-4 py-4 text-slate-700">
                    {invoice.project.name}
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-slate-700">
                    {invoice.billingPeriod}
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-slate-700">
                    {formatDate(invoice.invoiceDate)}
                  </td>
                  <td className="px-4 py-4 font-medium text-slate-700">
                    {formatCurrency(invoice.labourCharges)}
                  </td>
                  <td className="px-4 py-4 font-medium text-slate-700">
                    {formatCurrency(invoice.gstAmount)}
                  </td>
                  <td className="px-4 py-4 font-bold text-slate-700">
                    {formatCurrency(invoice.invoiceAmount)}
                  </td>
                  <td className="px-4 py-4">
                    <span
                      className="whitespace-nowrap rounded-full bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-600"
                    >
                      {invoice.status === "GENERATED" ? "Generated" : invoice.status}
                    </span>
                  </td>
                  <td className="relative px-4 py-4">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenMenu(openMenu === invoice.id ? null : invoice.id)
                      }
                      className="rounded border border-slate-200 px-2 py-1 text-slate-500 hover:bg-slate-50"
                      aria-label={`Actions for ${invoice.id}`}
                    >
                      ⋮
                    </button>
                    {openMenu === invoice.id && (
                      <div className="absolute right-4 top-10 z-10 w-36 rounded-lg border border-slate-200 bg-white p-1 text-sm shadow-lg">
                        <button
                          type="button"
                          className="block w-full rounded px-3 py-2 text-left hover:bg-slate-50"
                        >
                          View Invoice
                        </button>
                        <button
                          type="button"
                          className="block w-full rounded px-3 py-2 text-left hover:bg-slate-50"
                        >
                          Download PDF
                        </button>
                        <button
                          type="button"
                          className="block w-full rounded px-3 py-2 text-left hover:bg-slate-50"
                        >
                          Send Invoice
                        </button>
                        <button
                          type="button"
                          className="block w-full rounded px-3 py-2 text-left text-red-600 hover:bg-red-50"
                        >
                          Cancel Invoice
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-4 text-sm text-slate-500">
          <span>
            Showing {visibleInvoices.length ? 1 : 0} to {visibleInvoices.length} of {invoices.length} entries
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="rounded-lg border border-slate-300 px-3 py-2 hover:bg-slate-50"
            >
              Previous
            </button>
            <span className="text-slate-600">Page 1 of 1</span>
            <button
              type="button"
              className="rounded-lg border border-slate-300 px-3 py-2 hover:bg-slate-50"
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
