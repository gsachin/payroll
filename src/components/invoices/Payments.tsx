"use client";

import { useMemo, useState } from "react";

type Payment = {
  id: string;
  invoice: string;
  client: string;
  project: string;
  date: string;
  amount: number;
  method: string;
  reference: string;
  status: "Posted" | "Pending";
};

const payments: Payment[] = [
  {
    id: "PAY-2026-0014",
    invoice: "INV-2026-00146",
    client: "ABC Constructions",
    project: "Metro Line 3 Project",
    date: "31 May 2026",
    amount: 50000,
    method: "Bank Transfer",
    reference: "UTR1234567890",
    status: "Posted",
  },
  {
    id: "PAY-2026-0013",
    invoice: "INV-2026-00145",
    client: "ABC Constructions",
    project: "Airport Terminal Project",
    date: "30 May 2026",
    amount: 320000,
    method: "NEFT",
    reference: "UTR9876543210",
    status: "Posted",
  },
  {
    id: "PAY-2026-0012",
    invoice: "INV-2026-00144",
    client: "BuildWell Pvt Ltd",
    project: "Residential Tower Project",
    date: "29 May 2026",
    amount: 100000,
    method: "Bank Transfer",
    reference: "UTR4567891230",
    status: "Posted",
  },
  {
    id: "PAY-2026-0011",
    invoice: "INV-2026-00143",
    client: "L&T Construction",
    project: "Commercial Complex",
    date: "28 May 2026",
    amount: 75000,
    method: "Cheque",
    reference: "001234",
    status: "Posted",
  },
  {
    id: "PAY-2026-0010",
    invoice: "INV-2026-00142",
    client: "ABC Constructions",
    project: "Metro Line 3 Project",
    date: "26 May 2026",
    amount: 250000,
    method: "RTGS",
    reference: "RTGS00112233",
    status: "Posted",
  },
  {
    id: "PAY-2026-0009",
    invoice: "INV-2026-00141",
    client: "Urban Infra Ltd",
    project: "Bridge Construction",
    date: "24 May 2026",
    amount: 125000,
    method: "Bank Transfer",
    reference: "UTR9988776655",
    status: "Posted",
  },
  {
    id: "PAY-2026-0008",
    invoice: "INV-2026-00140",
    client: "Skyline Builders",
    project: "IT Park Project",
    date: "22 May 2026",
    amount: 220000,
    method: "NEFT",
    reference: "UTR6677889900",
    status: "Posted",
  },
  {
    id: "PAY-2026-0007",
    invoice: "INV-2026-00139",
    client: "ABC Constructions",
    project: "Airport Terminal Project",
    date: "20 May 2026",
    amount: 50000,
    method: "Bank Transfer",
    reference: "UTR1122334455",
    status: "Posted",
  },
];

const currency = (value: number) => `₹ ${value.toLocaleString("en-IN")}.00`;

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

export default function Payments() {
  const [search, setSearch] = useState("");
  const [client, setClient] = useState("All Clients");
  const [project, setProject] = useState("All Projects");
  const [method, setMethod] = useState("All Methods");
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const clients = [
    "All Clients",
    ...new Set(payments.map((payment) => payment.client)),
  ];
  const projects = [
    "All Projects",
    ...new Set(payments.map((payment) => payment.project)),
  ];
  const methods = [
    "All Methods",
    ...new Set(payments.map((payment) => payment.method)),
  ];
  const visiblePayments = useMemo(
    () =>
      payments.filter((payment) => {
        const query = search.toLowerCase();
        return (
          (!query ||
            `${payment.id} ${payment.invoice} ${payment.client} ${payment.reference}`
              .toLowerCase()
              .includes(query)) &&
          (client === "All Clients" || payment.client === client) &&
          (project === "All Projects" || payment.project === project) &&
          (method === "All Methods" || payment.method === method)
        );
      }),
    [client, method, project, search],
  );

  function exportPayments() {
    const csv = [
      "Payment ID,Invoice,Client,Project,Date,Amount,Payment Method,Reference,Status",
      ...visiblePayments.map((payment) =>
        [
          payment.id,
          payment.invoice,
          payment.client,
          payment.project,
          payment.date,
          payment.amount,
          payment.method,
          payment.reference,
          payment.status,
        ].join(","),
      ),
    ].join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    link.download = "payments.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <div className="space-y-6">
      <section className="border-0! bg-transparent! p-0! shadow-none!">
        <h1 className="text-3xl font-bold text-slate-900">Payments</h1>
        <p className="mt-2 text-slate-600">
          Track all payments received from clients
        </p>
      </section>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <SummaryCard
          tone="bg-emerald-100 text-emerald-600"
          icon="▣"
          label="Total Received"
          value="₹ 18,75,000"
          change="↑ 22.4%"
        />
        <SummaryCard
          tone="bg-amber-100 text-amber-600"
          icon="₹"
          label="Pending Amount"
          value="₹ 28,40,000"
          change="↓ 8.7%"
        />
        <SummaryCard
          tone="bg-violet-100 text-violet-600"
          icon="▣"
          label="Payments Count"
          value="14"
          change="↑ 16.7%"
        />
        <SummaryCard
          tone="bg-blue-100 text-blue-600"
          icon="▤"
          label="Overdue Amount"
          value="₹ 9,20,000"
          change="↑ 12.3%"
        />
        <SummaryCard
          tone="bg-pink-100 text-pink-600"
          icon="♙"
          label="Clients Paid"
          value="6"
          change="↑ 20.0%"
        />
      </div>
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1fr_1.8fr_auto_auto]">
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
              label: "Payment Method",
              value: method,
              setValue: setMethod,
              options: methods,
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
              Payment Month
            </span>
            <select className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-500">
              <option>May 2026</option>
              <option>April 2026</option>
              <option>March 2026</option>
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
              placeholder="Search by invoice no., client or reference..."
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
            onClick={exportPayments}
            className="mt-6 h-12 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            ⇩ Export
          </button>
        </div>
      </section>
      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-4">
          <h2 className="text-lg font-semibold text-slate-900">All Payments</h2>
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
          <table className="w-full min-w-[1100px] text-left">
            <thead className="bg-slate-50">
              <tr>
                {[
                  "Payment ID",
                  "Invoice No.",
                  "Client",
                  "Project",
                  "Payment Date",
                  "Amount (₹)",
                  "Payment Method",
                  "Reference / UTR",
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
              {visiblePayments.map((payment) => (
                <tr key={payment.id} className="hover:bg-slate-50">
                  <td className="px-4 py-4 font-medium text-blue-600">
                    {payment.id}
                  </td>
                  <td className="px-4 py-4 font-medium text-blue-600">
                    {payment.invoice}
                  </td>
                  <td className="px-4 py-4 font-medium text-slate-700">
                    {payment.client}
                  </td>
                  <td className="px-4 py-4 text-slate-700">
                    {payment.project}
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-slate-700">
                    {payment.date}
                  </td>
                  <td className="px-4 py-4 font-medium text-slate-700">
                    {currency(payment.amount)}
                  </td>
                  <td className="px-4 py-4 text-slate-700">{payment.method}</td>
                  <td className="px-4 py-4 text-slate-700">
                    {payment.reference}
                  </td>
                  <td className="px-4 py-4">
                    <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-600">
                      {payment.status}
                    </span>
                  </td>
                  <td className="relative px-4 py-4">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenMenu(openMenu === payment.id ? null : payment.id)
                      }
                      className="rounded border border-slate-200 px-2 py-1 text-slate-500 hover:bg-slate-50"
                      aria-label={`Actions for ${payment.id}`}
                    >
                      ⋮
                    </button>
                    {openMenu === payment.id && (
                      <div className="absolute right-4 top-10 z-10 w-40 rounded-lg border border-slate-200 bg-white p-1 text-sm shadow-lg">
                        <button
                          type="button"
                          className="block w-full rounded px-3 py-2 text-left hover:bg-slate-50"
                        >
                          View Payment
                        </button>
                        <button
                          type="button"
                          className="block w-full rounded px-3 py-2 text-left hover:bg-slate-50"
                        >
                          Download Receipt
                        </button>
                        <button
                          type="button"
                          className="block w-full rounded px-3 py-2 text-left text-red-600 hover:bg-red-50"
                        >
                          Reverse Payment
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
          <span>Showing 1 to {visiblePayments.length} of 14 entries</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="rounded-lg border border-slate-300 px-3 py-2 hover:bg-slate-50"
            >
              Previous
            </button>
            <span className="text-slate-600">Page 1 of 2</span>
            <button
              type="button"
              className="rounded-lg border border-slate-300 px-3 py-2 hover:bg-slate-50"
            >
              Next
            </button>
            <select className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option>10 / page</option>
              <option>25 / page</option>
            </select>
          </div>
        </div>
      </section>
    </div>
  );
}
