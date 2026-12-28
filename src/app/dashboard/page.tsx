"use client";

import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { getDashboardPath } from "@/lib/auth.config";
import { useEffect } from "react";

export default function DashboardIndexPage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status !== "loading") {
      if (!session?.user?.role) {
        router.replace("/login");
      } else {
        router.replace(getDashboardPath(session.user.role));
      }
    }
  }, [session, status, router]);

  return <div className="flex items-center justify-center min-h-screen">Loading...</div>;
}
