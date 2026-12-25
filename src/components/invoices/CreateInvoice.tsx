"use client";

import { useEffect, useMemo, useState } from "react";
import GenerateInvoice from "@/components/invoices/GenerateInvoice";
import PreviewInvoice from "@/components/invoices/PreviewInvoice";

type ClientOption = {
  id: string;
  name: string;
  gstNumber?: string | null;
  state?: string | null;
  addressLine1?: string | null;
  city?: string | null;
};
type ProjectOption = {
  id: string;
  name: string;
  clientId: string;
  code?: string | null;
  city?: string | null;
  state?: string | null;
};
type InvoiceSummary = {
  totalInvoice: number;
  totalEmployees: number;
  fullDays: number;
  halfDays: number;
  billableDays: number;
  presentDayBillRates: number[];
};
type GeneratedInvoice = {
  invoiceNumber: string;
  invoiceDate: string;
  invoiceAmount: number;
};

function DetailCard({
  tone,
  icon,
  label,
  value,
  detail,
}: {
  tone: string;
  icon: string;
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-3">
        <span
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl ${tone}`}
        >
          {icon}
        </span>
        <div>
          <p className="text-sm text-slate-500">{label}</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{value}</p>
          <p className="mt-1 text-xs font-semibold text-slate-600">{detail}</p>
        </div>
      </div>
    </div>
  );
}

export default function CreateInvoice() {
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [clientId, setClientId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [month, setMonth] = useState(() => {
    const currentDate = new Date();
    return `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, "0")}`;
  });
  const [format, setFormat] = useState<"summary" | "detailed">("summary");
  const [saved, setSaved] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [generatedInvoice, setGeneratedInvoice] =
    useState<GeneratedInvoice | null>(null);
  const [summary, setSummary] = useState<InvoiceSummary>({
    totalInvoice: 0,
    totalEmployees: 0,
    fullDays: 0,
    halfDays: 0,
    billableDays: 0,
    presentDayBillRates: [],
  });
  const [isLoadingOptions, setIsLoadingOptions] = useState(true);
  const [isLoadingSummary, setIsLoadingSummary] = useState(true);

  useEffect(() => {
    async function loadClients() {
      setIsLoadingOptions(true);
      try {
        const response = await fetch("/api/clients");
        if (!response.ok) throw new Error("Unable to load clients.");
        const data = (await response.json()) as ClientOption[];
        setClients(data);
        setClientId((current) => (current ? current : ""));
      } catch (error) {
        console.error(error);
      } finally {
        setIsLoadingOptions(false);
      }
    }

    void loadClients();
  }, []);

  useEffect(() => {
    async function loadProjects() {
      try {
        const response = await fetch("/api/projects");
        if (!response.ok) throw new Error("Unable to load projects.");
        const data = (await response.json()) as ProjectOption[];
        const filteredProjects = clientId
          ? data.filter((project) => project.clientId === clientId)
          : data;
        setProjects(filteredProjects);
        setProjectId((current) => {
          if (!clientId) return "";
          const hasSingleProject = filteredProjects.length === 1;
          if (hasSingleProject) return filteredProjects[0].id;
          if (!current) return "";
          return filteredProjects.some((project) => project.id === current)
            ? current
            : "";
        });
      } catch (error) {
        console.error(error);
        setProjects([]);
        setProjectId("");
      }
    }

    void loadProjects();
  }, [clientId]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadSummary() {
      setIsLoadingSummary(true);
      try {
        const params = new URLSearchParams({ month });
        if (clientId) params.set("clientId", clientId);
        if (projectId) params.set("projectId", projectId);

        const response = await fetch(
          `/api/invoices/summary?${params.toString()}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error("Unable to load invoice totals.");
        const data = (await response.json()) as InvoiceSummary;
        setSummary({
          totalInvoice: Number(data.totalInvoice ?? 0),
          totalEmployees: Number(data.totalEmployees ?? 0),
          fullDays: Number(data.fullDays ?? 0),
          halfDays: Number(data.halfDays ?? 0),
          billableDays: Number(data.billableDays ?? 0),
          presentDayBillRates: Array.isArray(data.presentDayBillRates)
            ? data.presentDayBillRates.map(Number)
            : [],
        });
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        console.error(error);
        setSummary({
          totalInvoice: 0,
          totalEmployees: 0,
          fullDays: 0,
          halfDays: 0,
          billableDays: 0,
          presentDayBillRates: [],
        });
      } finally {
        setIsLoadingSummary(false);
      }
    }

    void loadSummary();

    return () => controller.abort();
  }, [clientId, month, projectId]);

  const selectedClient =
    clients.find((client) => client.id === clientId) ?? null;
  const selectedProject =
    projects.find((project) => project.id === projectId) ?? null;
  const billingMonths = useMemo(() => {
    const currentDate = new Date();

    return Array.from({ length: 3 }, (_, offset) => {
      const date = new Date(
        currentDate.getFullYear(),
        currentDate.getMonth() - offset,
        1,
      );
      const value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

      return {
        value,
        label: date.toLocaleString("en-IN", {
          month: "long",
          year: "numeric",
        }),
      };
    });
  }, []);
  const labourCharges = summary.presentDayBillRates.reduce(
    (totalCharges, billRate) => totalCharges + billRate,
    0,
  );
  const gst = labourCharges * 0.18;
  const total = labourCharges + gst;
  const formattedTotal = useMemo(
    () => `₹ ${total.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`,
    [total],
  );

  const monthLabel = useMemo(() => {
    const [year, monthNumber] = month.split("-").map(Number);
    if (!year || !monthNumber) return "Current month";
    return new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleString(
      "en-IN",
      { month: "long", year: "numeric" },
    );
  }, [month]);

  const periodLabel = useMemo(() => {
    const [year, monthNumber] = month.split("-").map(Number);
    if (!year || !monthNumber) return "Current billing period";
    const firstDay = new Date(Date.UTC(year, monthNumber - 1, 1));
    const lastDay = new Date(Date.UTC(year, monthNumber, 0));
    return `${firstDay.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })} - ${lastDay.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}`;
  }, [month]);

  async function handleGenerateInvoice() {
    if (!clientId || !projectId) {
      throw new Error("Select a client and project before generating an invoice.");
    }

    const response = await fetch("/api/invoices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientId,
        projectId,
        billingPeriod: month,
        invoiceFormat: format === "summary" ? "SUMMARY" : "DETAILED",
        labourCharges,
        gstAmount: gst,
        invoiceAmount: total,
      }),
    });
    const data = (await response.json()) as GeneratedInvoice & { error?: string };
    if (!response.ok) throw new Error(data.error ?? "Unable to generate invoice.");
    setGeneratedInvoice(data);
  }

  if (generatedInvoice) {
    return (
      <GenerateInvoice
        client={selectedClient}
        project={selectedProject}
        periodLabel={periodLabel}
        format={format}
        labourCharges={labourCharges}
        gst={gst}
        invoice={generatedInvoice}
      />
    );
  }

  if (showPreview) {
    return (
      <PreviewInvoice
        client={selectedClient}
        project={selectedProject}
        periodLabel={periodLabel}
        monthLabel={monthLabel}
        format={format}
        fullDays={summary.fullDays}
        halfDays={summary.halfDays}
        billableDays={summary.billableDays}
        labourCharges={labourCharges}
        gst={gst}
        total={total}
        onBack={() => setShowPreview(false)}
        onSaveDraft={() => setSaved(true)}
        onGenerate={handleGenerateInvoice}
        saved={saved}
      />
    );
  }

  return (
    <div className="invoice-screen space-y-6">
      <section className="border-0! bg-transparent! p-0! shadow-none!">
        <h1 className="text-3xl font-bold text-slate-900">Create Invoice</h1>
        <p className="mt-2 text-slate-600">
          Select client, project, billing period and invoice format
        </p>
      </section>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_288px]">
        <div className="space-y-6">
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="grid gap-4 md:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">
                  Select Client <b className="text-red-500">*</b>
                </span>
                <select
                  value={clientId}
                  onChange={(event) => setClientId(event.target.value)}
                  disabled={isLoadingOptions}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-500"
                >
                  <option value="">All Clients</option>
                  {clients.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name}
                    </option>
                  ))}
                </select>
                <span className="mt-2 block rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  {selectedClient ? (
                    <>
                      GSTIN: {selectedClient.gstNumber ?? "N/A"}{" "}
                      <span className="mx-1">|</span> State:{" "}
                      {selectedClient.state ?? "N/A"}
                    </>
                  ) : (
                    "Show invoice totals across all active clients"
                  )}
                </span>
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">
                  Select Project <b className="text-red-500">*</b>
                </span>
                <select
                  value={projectId}
                  onChange={(event) => setProjectId(event.target.value)}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-500"
                >
                  <option value="">All Projects</option>
                  {projects.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name}
                    </option>
                  ))}
                </select>
                <span className="mt-2 block rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  {selectedProject ? (
                    <>
                      Project Code: {selectedProject.code ?? "N/A"}{" "}
                      <span className="mx-1">|</span> Location:{" "}
                      {selectedProject.city ?? "N/A"},{" "}
                      {selectedProject.state ?? "N/A"}
                    </>
                  ) : (
                    "Project totals will be aggregated for the selected client"
                  )}
                </span>
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">
                  Billing Month <b className="text-red-500">*</b>
                </span>
                <select
                  value={month}
                  onChange={(event) => setMonth(event.target.value)}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-500"
                >
                  {billingMonths.map((billingMonth) => (
                    <option key={billingMonth.value} value={billingMonth.value}>
                      {billingMonth.label}
                    </option>
                  ))}
                </select>
                <span className="mt-2 block px-1 text-xs text-slate-600">
                  Billing Period: {periodLabel}
                </span>
              </label>
            </div>
          </section>
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">
              Invoice Format <b className="text-red-500">*</b>
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Choose how you want to generate the invoice for the client.
            </p>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <button
                type="button"
                onClick={() => setFormat("summary")}
                className={`flex items-start gap-4 rounded-xl border p-5 text-left transition ${format === "summary" ? "border-blue-500 bg-blue-50/40" : "border-slate-200 hover:bg-slate-50"}`}
              >
                <span
                  className={`mt-1 flex h-10 w-10 items-center justify-center rounded-full text-xl ${format === "summary" ? "bg-blue-100 text-blue-600" : "bg-slate-100 text-slate-500"}`}
                >
                  ▣
                </span>
                <span>
                  <strong className="block text-sm text-slate-900">
                    Summary Invoice (Recommended)
                  </strong>
                  <span className="mt-2 block text-sm leading-6 text-slate-600">
                    Consolidated labour charges as one lump sum amount.
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => setFormat("detailed")}
                className={`flex items-start gap-4 rounded-xl border p-5 text-left transition ${format === "detailed" ? "border-blue-500 bg-blue-50/40" : "border-slate-200 hover:bg-slate-50"}`}
              >
                <span
                  className={`mt-1 flex h-10 w-10 items-center justify-center rounded-full text-xl ${format === "detailed" ? "bg-emerald-100 text-emerald-600" : "bg-slate-100 text-slate-500"}`}
                >
                  ♧
                </span>
                <span>
                  <strong className="block text-sm text-slate-900">
                    Detailed Invoice
                  </strong>
                  <span className="mt-2 block text-sm leading-6 text-slate-600">
                    Employee-wise attendance, role, rate and amount shown in
                    invoice.
                  </span>
                </span>
              </button>
            </div>
            <div className="mt-4 rounded-xl bg-blue-50 p-4 text-sm text-blue-900">
              <strong>
                {format === "summary"
                  ? "Summary Invoice Selected"
                  : "Detailed Invoice Selected"}
              </strong>
              <p className="mt-1">
                Client will receive a {format} labour-charge invoice.
              </p>
            </div>
          </section>
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">
              Attendance Summary{" "}
              <span className="text-sm text-slate-500">ⓘ</span>
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <DetailCard
                tone="bg-violet-100 text-violet-600"
                icon="♙"
                label="Total Employees"
                value={
                  isLoadingSummary ? "..." : String(summary.totalEmployees)
                }
                detail="Active in selected scope"
              />
              <DetailCard
                tone="bg-emerald-100 text-emerald-600"
                icon="▣"
                label="Full Days"
                value={isLoadingSummary ? "..." : String(summary.fullDays)}
                detail="Approved"
              />
              <DetailCard
                tone="bg-amber-100 text-amber-600"
                icon="▣"
                label="Half Days"
                value={isLoadingSummary ? "..." : String(summary.halfDays)}
                detail="Approved"
              />
              <DetailCard
                tone="bg-blue-100 text-blue-600"
                icon="▣"
                label="Total Billable Days"
                value={isLoadingSummary ? "..." : String(summary.billableDays)}
                detail="(Full + Half Days)"
              />
            </div>
            <div className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
              ✓ Attendance locked for this period. Only approved attendance in{" "}
              <strong>{monthLabel}</strong> is considered.
            </div>
          </section>
        </div>
        <aside className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">
            Invoice Summary
          </h2>
          <div className="mt-5 border-b border-slate-200 pb-4">
            <p className="text-sm font-semibold text-slate-700">
              Billing Period
            </p>
            <p className="mt-2 text-sm text-slate-900">{periodLabel}</p>
          </div>
          <div className="border-b border-slate-200 py-4">
            <p className="text-sm font-semibold text-slate-700">
              Invoice Format
            </p>
            <span className="mt-2 inline-block rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
              {format === "summary" ? "Summary Invoice" : "Detailed Invoice"}
            </span>
          </div>
          <dl className="space-y-3 border-b border-slate-200 py-4 text-sm">
            <div className="flex justify-between">
              <dt>Full Days</dt>
              <dd className="font-semibold">
                {isLoadingSummary ? "..." : summary.fullDays}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt>Half Days</dt>
              <dd className="font-semibold">
                {isLoadingSummary ? "..." : summary.halfDays}
              </dd>
            </div>
            <div className="flex justify-between border-t border-slate-100 pt-3">
              <dt>Labour Charges</dt>
              <dd className="font-semibold">
                ₹ {labourCharges.toLocaleString("en-IN", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt>GST (18%)</dt>
              <dd className="font-semibold">
                ₹ {gst.toLocaleString("en-IN")}.00
              </dd>
            </div>
          </dl>
          <div className="flex justify-between py-5 text-sm font-bold text-slate-900">
            <span>Total Invoice Amount</span>
            <span className="text-xl text-blue-600">{formattedTotal}</span>
          </div>
          <div className="rounded-xl bg-blue-50 p-4 text-sm text-blue-900">
            <strong>Amount in Words</strong>
            <p className="mt-1">
              {isLoadingSummary
                ? "Calculating amount..."
                : "This amount is based on approved attendance and active billing rates."}
            </p>
          </div>
          <div className="mt-4 rounded-xl bg-blue-50 p-4 text-sm text-blue-900">
            ⓘ Calculations are based on approved attendance and client billing
            rates.
          </div>
          <button
            type="button"
            className="mt-5 w-full rounded-lg border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            ◉ View Detailed Calculation
          </button>
        </aside>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <button
          type="button"
          className="mr-auto rounded-lg border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => setSaved(true)}
          className="rounded-lg border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          ▣ {saved ? "Draft Saved" : "Save as Draft"}
        </button>
        <button
          type="button"
          onClick={() => setShowPreview(true)}
          className="rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Preview Invoice →
        </button>
      </div>
    </div>
  );
}
