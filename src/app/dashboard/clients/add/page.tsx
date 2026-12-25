"use client";

import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect } from "react";
import { AddClientForm } from "@/components/clients/AddClientForm";

export default function AddClientPage() {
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

  return <AddClientForm />;
}
