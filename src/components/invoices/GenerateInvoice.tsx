"use client";

type GeneratedClient = { name: string } | null;
type GeneratedProject = { name: string } | null;

function money(value: number) {
  return `₹ ${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function GenerateInvoice({
  client,
  project,
  periodLabel,
  format,
  labourCharges,
  gst,
  invoice,
}: {
  client: GeneratedClient;
  project: GeneratedProject;
  periodLabel: string;
  format: "summary" | "detailed";
  labourCharges: number;
  gst: number;
  invoice: { invoiceNumber: string; invoiceDate: string; invoiceAmount: number };
}) {
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-6 py-10 text-center shadow-sm">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-4 border-emerald-700 text-4xl font-bold text-emerald-700">✓</div>
        <h1 className="mt-5 text-2xl font-bold text-emerald-800">Invoice Generated Successfully!</h1>
        <p className="mt-2 text-sm text-slate-700">Your invoice has been generated and is ready.</p>
        <p className="mx-auto mt-5 w-fit rounded-lg bg-emerald-100 px-5 py-3 font-semibold text-emerald-800">Invoice Number: {invoice.invoiceNumber}</p>
      </div>

      <section className="grid gap-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm lg:grid-cols-[280px_1fr_280px]">
        <div className="border-b border-slate-200 pb-5 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-6">
          <p className="text-sm font-semibold text-slate-600">Invoice Amount</p>
          <p className="mt-3 text-3xl font-bold text-slate-900">{money(invoice.invoiceAmount)}</p>
          <p className="mt-3 text-sm text-slate-600">Labour {money(labourCharges)}</p>
          <p className="text-sm text-slate-600">GST {money(gst)}</p>
        </div>
        <dl className="grid gap-4 border-b border-slate-200 pb-5 text-sm sm:grid-cols-2 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-6"><div><dt className="text-slate-500">Client</dt><dd className="mt-1 font-semibold">{client?.name ?? "-"}</dd></div><div><dt className="text-slate-500">Project</dt><dd className="mt-1 font-semibold">{project?.name ?? "-"}</dd></div><div><dt className="text-slate-500">Billing Period</dt><dd className="mt-1 font-semibold">{periodLabel}</dd></div></dl>
        <dl className="grid content-start gap-4 text-sm"><div><dt className="text-slate-500">Invoice Date</dt><dd className="mt-1 font-semibold">{new Date(invoice.invoiceDate).toLocaleDateString("en-IN")}</dd></div><div><dt className="text-slate-500">Invoice Format</dt><dd className="mt-1 w-fit rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{format === "summary" ? "Summary Invoice" : "Detailed Invoice"}</dd></div><div><dt className="text-slate-500">Status</dt><dd className="mt-1 w-fit rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">Generated</dd></div></dl>
      </section>

      <div className="flex justify-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><button type="button" className="rounded-lg border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700">View Invoice</button><button type="button" className="rounded-lg border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700">Download PDF</button><button type="button" className="rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white">Go to Invoice Details →</button></div>
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"><h2 className="text-lg font-bold text-slate-900">What&apos;s Next?</h2><div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-4"><div className="rounded-lg border border-slate-200 p-4"><p className="font-semibold">Record Payment</p><p className="mt-2 text-sm text-slate-600">Record payment received against this invoice.</p><a className="mt-4 block text-sm font-semibold text-blue-600">Record Payment →</a></div><div className="rounded-lg border border-slate-200 p-4"><p className="font-semibold">Send to Client</p><p className="mt-2 text-sm text-slate-600">Send this invoice to your client.</p><a className="mt-4 block text-sm font-semibold text-blue-600">Send Invoice →</a></div><div className="rounded-lg border border-slate-200 p-4"><p className="font-semibold">Duplicate Invoice</p><p className="mt-2 text-sm text-slate-600">Create another invoice for a different period.</p><a className="mt-4 block text-sm font-semibold text-blue-600">Duplicate →</a></div><div className="rounded-lg border border-slate-200 p-4"><p className="font-semibold">Print Invoice</p><p className="mt-2 text-sm text-slate-600">Print a copy of the invoice.</p><a className="mt-4 block text-sm font-semibold text-blue-600">Print →</a></div></div></section>
    </div>
  );
}