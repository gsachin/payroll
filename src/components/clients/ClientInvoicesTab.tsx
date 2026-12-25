import {
  EmptyProfileState,
  formatProfileAmount,
  formatProfileDate,
  ProfileSection,
} from "@/components/employees/profile/ProfileField";
import type { ClientInvoice } from "./client-profile-types";

export default function ClientInvoicesTab({
  invoices,
}: {
  invoices: ClientInvoice[];
}) {
  return (
    <ProfileSection title="Invoices" className="mt-1">
      {invoices.length === 0 ? (
        <EmptyProfileState message="No invoices are recorded for this client." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[650px] text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Invoice</th>
                <th className="px-4 py-3 font-semibold">Project</th>
                <th className="px-4 py-3 font-semibold">Billing Period</th>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 text-right font-semibold">Amount</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((invoice) => (
                <tr key={invoice.id} className="border-t border-slate-100">
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {invoice.invoiceNumber}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {invoice.projectName}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {invoice.billingPeriod}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {formatProfileDate(invoice.invoiceDate)}
                  </td>
                  <td className="px-4 py-3 text-right font-medium text-slate-900">
                    {formatProfileAmount(invoice.invoiceAmount)}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {invoice.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </ProfileSection>
  );
}
