"use client";

import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect } from "react";
import { StatCard } from "@/components/ui/StatCard";

const adminTasks = [
  {
    title: "Content moderation",
    description: "Review flagged posts and approve pending submissions.",
    status: "12 pending",
  },
  {
    title: "Support tickets",
    description: "Respond to user inquiries and escalate when needed.",
    status: "5 open",
  },
  {
    title: "Reports",
    description: "Download weekly activity and engagement summaries.",
    status: "Ready",
  },
];

export default function AdminDashboardPage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status !== "loading") {
      if (!session?.user || session.user.role !== "ADMIN") {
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
        <h1 className="text-3xl font-bold text-slate-900">Admin Dashboard</h1>
        <p className="mt-2 text-slate-600">
          Welcome back, {session.user.name}. Manage day-to-day operations from here.
        </p>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <StatCard label="Assigned tasks" value="17" />
        <StatCard label="Completed today" value="8" />
        <StatCard label="Team members online" value="4" />
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-card">
        <h2 className="text-lg font-semibold text-slate-900">Your workspace</h2>
        <p className="mt-1 text-sm text-slate-600">
          Admin-level tools and operational tasks.
        </p>

        <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {adminTasks.map((task) => (
            <article
              key={task.title}
              className="rounded-xl border border-slate-200 bg-slate-50 p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-semibold text-slate-900">{task.title}</h3>
                <span className="rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                  {task.status}
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-600">{task.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
        You are signed in with the <strong>Admin</strong> role. Super admin pages and
        system settings are restricted to super admin accounts.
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
