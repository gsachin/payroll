"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import ClientManagementList from "@/components/clients/ClientManagementList";
import { PageHeader } from "@/components/ui/PageHeader";

export default function ClientsPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [clients, setClients] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (status !== "loading") {
      if (!session?.user || (session.user.role !== "SUPER_ADMIN" && session.user.role !== "ADMIN")) {
        router.replace("/login");
        return;
      }

      const fetchClients = async () => {
        try {
          const response = await fetch("/api/clients");
          if (response.ok) {
            const data = await response.json();
            setClients(data);
          }
        } catch (error) {
          console.error("Failed to fetch clients:", error);
        } finally {
          setIsLoading(false);
        }
      };

      fetchClients();
    }
  }, [session, status, router]);

  if (status === "loading" || isLoading) {
    return <div className="flex items-center justify-center min-h-screen">Loading...</div>;
  }

  if (!session?.user) {
    return null;
  }

  if (clients.length === 0) {
    return (
      <div className="space-y-8">
        <PageHeader
          title="Clients"
          subtitle="Manage all your clients and their projects"
          actions={
            <Link
              href="/dashboard/clients/add"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              <span className="text-lg leading-none">＋</span>
              Add Client
            </Link>
          }
        />

        <div className="rounded-3xl border border-slate-200 bg-white p-10 shadow-sm">
          <div className="mx-auto flex max-w-2xl flex-col items-center justify-center text-center">
            <div className="mb-8 flex w-full max-w-md items-center justify-center">
              <div className="relative h-52 w-full max-w-md">
                <div className="absolute bottom-3 left-1/2 h-28 w-60 -translate-x-1/2 rounded-3xl border border-slate-200 bg-slate-100/90 shadow-inner" />
                <div className="absolute left-1/2 top-8 h-24 w-52 -translate-x-1/2 rounded-2xl border border-slate-200 bg-slate-50 shadow-md" />
                <div className="absolute left-1/2 top-14 flex h-16 w-16 -translate-x-1/2 items-center justify-center rounded-full bg-blue-100 text-blue-600 shadow-sm">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-8 w-8">
                    <path d="M16 19v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="10" cy="7" r="4" />
                    <path d="M21 19v-2a4 4 0 0 0-3-3.87" />
                    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
                </div>
                <div className="absolute left-10 top-16 h-16 w-16 rounded-xl border border-slate-200 bg-slate-100 opacity-70" />
                <div className="absolute right-14 top-16 h-12 w-12 rounded-xl border border-slate-200 bg-slate-100 opacity-70" />
                <div className="absolute right-8 bottom-10 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 shadow-sm">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-8 w-8">
                    <path d="M8 3h7l5 5v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
                    <path d="M15 3v6h6" />
                    <path d="M10 13h4M10 17h4" />
                  </svg>
                </div>
              </div>
            </div>

            <h2 className="text-4xl font-bold tracking-tight text-slate-900">You don&apos;t have any clients yet</h2>
            <p className="mt-5 max-w-lg text-lg text-slate-600">
              Add your first client to start managing projects, workforce, invoices and more.
            </p>

            <Link
              href="/dashboard/clients/add"
              className="mt-8 inline-flex w-full max-w-sm items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-4 text-base font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              <span className="text-xl leading-none">＋</span>
              Add Your First Client
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <ClientManagementList clients={clients} />;
}
