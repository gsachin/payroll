import type { ReactNode } from "react";

type PaymentHistoryProps = { children?: ReactNode };

export default function PaymentHistory({ children }: PaymentHistoryProps) {
  return children ? (
    <>{children}</>
  ) : (
    <section className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-card">
      Payment history will be available here.
    </section>
  );
}
