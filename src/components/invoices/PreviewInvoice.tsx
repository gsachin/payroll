"use client";

type PreviewClient = {
  name: string;
  gstNumber?: string | null;
  state?: string | null;
  addressLine1?: string | null;
  city?: string | null;
};

type PreviewProject = {
  name: string;
  code?: string | null;
  city?: string | null;
  state?: string | null;
};

function money(value: number) {
  return `₹ ${value.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function PreviewInvoice({
  client,
  project,
  periodLabel,
  monthLabel,
  format,
  fullDays,
  halfDays,
  billableDays,
  labourCharges,
  gst,
  total,
  onBack,
  onSaveDraft,
  onGenerate,
  saved,
}: {
  client: PreviewClient | null;
  project: PreviewProject | null;
  periodLabel: string;
  monthLabel: string;
  format: "summary" | "detailed";
  fullDays: number;
  halfDays: number;
  billableDays: number;
  labourCharges: number;
  gst: number;
  total: number;
  onBack: () => void;
  onSaveDraft: () => void;
  onGenerate: () => Promise<void>;
  saved: boolean;
}) {
  const clientName = client?.name ?? "All Clients";
  const projectName = project?.name ?? "All Projects";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 bg-white px-5 py-3 shadow-sm">
        <div className="grid min-w-[520px] flex-1 grid-cols-[1fr_auto_1fr_auto_1fr] items-center text-sm font-semibold">
          <span className="flex items-center gap-2 text-emerald-600">
            <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-emerald-500 bg-white text-sm">✓</span>
            Select Details
          </span>
          <span className="mx-5 w-full border-t-2 border-solid border-slate-200" />
          <span className="flex items-center justify-center gap-2 text-blue-600">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 text-sm text-white">2</span>
            Invoice Preview
          </span>
          <span className="mx-5 w-full border-t-2 border-solid border-slate-200" />
          <span className="flex items-center justify-end gap-2 text-slate-500">
            <span className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-300 bg-white text-sm">3</span>
            Generate Invoice
          </span>
        </div>
        <button type="button" onClick={onBack} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          ← Back to Edit
        </button>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-5 flex items-start justify-between border-b border-slate-200 pb-5">
            <div>
              <p className="text-xl font-bold text-slate-900">ABC LABOUR SERVICES</p>
              <p className="mt-1 text-xs text-slate-500">Labour and workforce services</p>
            </div>
            <div className="text-right">
              <p className="text-xl font-bold text-slate-900">TAX INVOICE</p>
              <p className="mt-1 text-xs text-slate-500">Invoice Date: {new Date().toLocaleDateString("en-IN")}</p>
              <p className="text-xs text-slate-500">Billing Period: {periodLabel}</p>
            </div>
          </div>

          <div className="grid gap-4 border-b border-slate-200 pb-5 text-sm md:grid-cols-2">
            <div><p className="font-semibold text-slate-500">BILLED TO</p><p className="mt-1 font-bold text-slate-900">{clientName}</p><p className="text-slate-600">{client?.addressLine1 ?? "Client address not available"}</p><p className="text-slate-600">{client?.city ?? ""}{client?.state ? `, ${client.state}` : ""}</p><p className="text-slate-600">GSTIN: {client?.gstNumber ?? "N/A"}</p></div>
            <div><p className="font-semibold text-slate-500">SHIP TO (SITE ADDRESS)</p><p className="mt-1 font-bold text-slate-900">{projectName}</p><p className="text-slate-600">{project?.city ?? "Project location not available"}{project?.state ? `, ${project.state}` : ""}</p><p className="text-slate-600">Project Code: {project?.code ?? "N/A"}</p></div>
          </div>

          <table className="mt-5 w-full text-left text-sm">
            <thead className="bg-slate-100 text-xs uppercase text-slate-600"><tr><th className="p-3">Sr. No.</th><th className="p-3">Description of Service / Labour</th><th className="p-3 text-right">Amount (₹)</th></tr></thead>
            <tbody><tr className="border-b border-slate-200"><td className="p-3">1</td><td className="p-3 font-semibold">Labour Charges for {projectName}<span className="block text-xs font-normal text-slate-500">For the Month of {monthLabel}</span></td><td className="p-3 text-right font-semibold">{money(labourCharges)}</td></tr></tbody>
            <tfoot><tr><td colSpan={2} className="p-3 text-right font-semibold">Subtotal</td><td className="p-3 text-right font-semibold">{money(labourCharges)}</td></tr><tr><td colSpan={2} className="p-3 text-right font-semibold">GST (18%)</td><td className="p-3 text-right font-semibold">{money(gst)}</td></tr><tr className="bg-blue-50 text-blue-700"><td colSpan={2} className="p-3 text-right font-bold">Total Invoice Amount</td><td className="p-3 text-right text-lg font-bold">{money(total)}</td></tr></tfoot>
          </table>
          <p className="mt-5 text-xs text-slate-500">This invoice is based on approved attendance and client billing rates.</p>
        </section>

        <aside className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">Invoice Summary</h2>
          <dl className="mt-5 space-y-4 border-b border-slate-200 pb-5 text-sm"><div className="flex justify-between"><dt>Client</dt><dd className="font-semibold text-right">{clientName}</dd></div><div className="flex justify-between"><dt>Project</dt><dd className="font-semibold text-right">{projectName}</dd></div><div className="flex justify-between"><dt>Billing Period</dt><dd className="font-semibold text-right">{periodLabel}</dd></div><div className="flex justify-between"><dt>Invoice Format</dt><dd><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{format === "summary" ? "Summary Invoice" : "Detailed Invoice"}</span></dd></div></dl>
          <dl className="space-y-4 border-b border-slate-200 py-5 text-sm"><div className="flex justify-between"><dt>Full Days</dt><dd className="font-semibold">{fullDays}</dd></div><div className="flex justify-between"><dt>Half Days</dt><dd className="font-semibold">{halfDays}</dd></div><div className="flex justify-between"><dt>Total Billable Days</dt><dd className="font-semibold">{billableDays}</dd></div><div className="flex justify-between"><dt>Labour Charges</dt><dd className="font-semibold">{money(labourCharges)}</dd></div><div className="flex justify-between"><dt>GST (18%)</dt><dd className="font-semibold">{money(gst)}</dd></div></dl>
          <div className="flex justify-between py-5 font-bold"><span>Total Invoice Amount</span><span className="text-xl text-blue-600">{money(total)}</span></div>
          <div className="rounded-lg bg-blue-50 p-4 text-sm text-blue-900">ⓘ This invoice is based on approved attendance and client billing rates.</div>
        </aside>
      </div>

      <div className="flex flex-wrap justify-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <button type="button" onClick={onBack} className="mr-auto rounded-lg border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
        <button type="button" onClick={onSaveDraft} className="rounded-lg border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">▣ {saved ? "Draft Saved" : "Save as Draft"}</button>
        <button type="button" onClick={() => void onGenerate()} className="rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700">Generate Invoice →</button>
      </div>
    </div>
  );
}