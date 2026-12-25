"use client";

import { Suspense } from "react";
import LoginForm from "@/components/LoginForm";

const demoAccounts = [
  {
    role: "Super Admin",
    email: "superadmin@admin.com",
    password: "SuperAdmin@123",
  },
  {
    role: "Admin",
    email: "admin@admin.com",
    password: "Admin@123",
  },
];

export default function LoginPage() {
  return (
    <div className="flex min-h-full flex-1 items-center justify-center bg-gradient-to-br from-slate-100 via-white to-indigo-50 px-4 py-12">
      <div className="grid w-full max-w-5xl gap-8 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="mb-8">
            <p className="text-sm font-semibold uppercase tracking-wide text-indigo-600">
              Admin Portal
            </p>
            <h1 className="mt-2 text-3xl font-bold text-slate-900">Sign in to continue</h1>
            <p className="mt-2 text-slate-600">
              Use your super admin or admin credentials to access the dashboard.
            </p>
          </div>

          <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-slate-100" />}>
            <LoginForm />
          </Suspense>
        </section>

        <aside className="rounded-2xl border border-indigo-100 bg-indigo-600 p-8 text-white shadow-lg">
          <h2 className="text-xl font-semibold">Demo accounts</h2>
          <p className="mt-2 text-indigo-100">
            Seeded users for local development and testing.
          </p>

          <div className="mt-6 space-y-4">
            {demoAccounts.map((account) => (
              <div
                key={account.email}
                className="rounded-xl border border-indigo-400/40 bg-indigo-500/40 p-4"
              >
                <p className="text-sm font-semibold uppercase tracking-wide text-indigo-100">
                  {account.role}
                </p>
                <p className="mt-2 text-sm">
                  <span className="text-indigo-100">Email:</span> {account.email}
                </p>
                <p className="text-sm">
                  <span className="text-indigo-100">Password:</span> {account.password}
                </p>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
