import type { ReactNode } from "react";

type ExpensesProps = { children?: ReactNode };

export default function Expenses({ children }: ExpensesProps) {
  return children ? (
    <>{children}</>
  ) : (
    <section className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-card">
      Expenses management will be available here.
    </section>
  );
}
