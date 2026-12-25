"use client";

import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect } from "react";
import { AttendanceManagementPanel } from "@/components/attendance/AttendanceManagementPanel";

export default function AttendanceDashboardPage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status !== "loading") {
      if (!session?.user) {
        router.replace("/login");
      }
    }
  }, [session, status, router]);

  if (status === "loading" || !session?.user) {
    return <div className="flex items-center justify-center min-h-screen">Loading...</div>;
  }

  return <AttendanceManagementPanel currentUser={session.user} />;
}
