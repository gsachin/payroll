"use client";

import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { getDashboardPath } from "@/lib/auth.config";
import { useEffect } from "react";

export default function HomePage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status !== "loading") {
      if (session?.user?.role) {
        router.replace(getDashboardPath(session.user.role));
      } else {
        router.replace("/login");
      }
    }
  }, [session, status, router]);

  return <div className="flex items-center justify-center min-h-screen">Loading...</div>;
}
