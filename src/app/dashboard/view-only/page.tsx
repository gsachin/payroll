"use client";

import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect } from "react";
import { StatCard } from "@/components/ui/StatCard";

export default function ViewOnlyDashboardPage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status !== "loading") {
      if (!session?.user || session.user.role !== "VIEW_ONLY_ADMIN") {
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
        <h1 className="text-3xl font-bold text-slate-900">Read-Only Admin Dashboard</h1>
        <p className="mt-2 text-slate-600">
          You have read-only access to dashboards and reports. Browse insights and compliance data here.
        </p>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <StatCard label="Reports available" value="24" />
        <StatCard label="Active viewers" value="8" />
        <StatCard label="Audit items" value="2" />
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Read-only access</h2>
        <p className="mt-1 text-sm text-slate-600">
          Your permissions are limited to viewing dashboards and system analytics. No edits are allowed.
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
