"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect } from "react";
import RoleForm from "@/components/roles/RoleForm";

export default function AddRolePage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status !== "loading") {
      if (!session?.user || (session.user.role !== "SUPER_ADMIN" && session.user.role !== "ADMIN")) {
        router.replace("/login");
      }
    }
  }, [session, status, router]);

  if (status === "loading" || !session?.user) {
    return <div className="flex items-center justify-center min-h-screen">Loading...</div>;
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <div>
          <nav className="text-sm text-slate-500">
            <Link href="/dashboard/roles" className="text-slate-600 font-medium">Roles</Link>
            <span className="mx-2">/</span>
            <span className="text-slate-400">Add Role</span>
          </nav>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-2">Add Role</h1>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-card">
        <RoleForm />
      </div>
    </div>
  );
}
