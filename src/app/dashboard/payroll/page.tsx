"use client";

import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect } from "react";
import PayrollManagementScreen from "@/components/payroll/PayrollManagementScreen";

export default function PayrollDashboardPage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status !== "loading" && !session?.user) {
      router.replace("/login");
    }
  }, [session, status, router]);

  if (status === "loading" || !session?.user) {
    return <div className="flex min-h-screen items-center justify-center">Loading...</div>;
  }

  return <PayrollManagementScreen />;
}