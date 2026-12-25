"use client";

import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect } from "react";
import { StatCard } from "@/components/ui/StatCard";

export default function EmployeeDashboardPage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status !== "loading") {
      if (!session?.user || session.user.role !== "EMPLOYEE") {
        router.replace("/login");
      }
    }
  }, [session, status, router]);

  if (status === "loading" || !session?.user) {
    return <div className="flex items-center justify-center min-h-screen">Loading...</div>;
  }

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-3xl font-bold text-slate-900">Employee Dashboard</h1>
        <p className="mt-2 text-slate-600">
          Welcome back, {session.user.name}. Access your assigned tasks and team updates here.
        </p>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <StatCard label="Open tasks" value="12" />
        <StatCard label="Pending review" value="3" />
        <StatCard label="Team messages" value="9" />
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Your workspace</h2>
        <p className="mt-1 text-sm text-slate-600">
          Use this dashboard to stay on top of your assignments, notifications, and approvals.
        </p>
      </section>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-2 text-3xl font-bold text-slate-900">{value}</p>
    </div>
  );
}
