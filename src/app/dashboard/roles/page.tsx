"use client";

import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import RoleManagementList from "@/components/roles/RoleManagementList";

export default function RolesPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [roles, setRoles] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (status !== "loading") {
      if (!session?.user || (session.user.role !== "SUPER_ADMIN" && session.user.role !== "ADMIN")) {
        router.replace("/login");
        return;
      }

      const fetchRoles = async () => {
        try {
          const response = await fetch("/api/roles");
          if (response.ok) {
            const data = await response.json();
            setRoles(data);
          }
        } catch (error) {
          console.error("Failed to fetch roles:", error);
        } finally {
          setIsLoading(false);
        }
      };

      fetchRoles();
    }
  }, [session, status, router]);

  if (status === "loading" || isLoading) {
    return <div className="flex items-center justify-center min-h-screen">Loading...</div>;
  }

  if (!session?.user) {
    return null;
  }

  return <RoleManagementList roles={roles} />;
}
