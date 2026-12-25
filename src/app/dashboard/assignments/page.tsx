"use client";

import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import AssignmentManagementList from "@/components/assignments/AssignmentManagementList";

export default function DashboardAssignmentsPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [assignments, setAssignments] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (status !== "loading") {
      if (!session?.user || (session.user.role !== "SUPER_ADMIN" && session.user.role !== "ADMIN")) {
        router.replace("/login");
        return;
      }

      const fetchAssignments = async () => {
        try {
          const response = await fetch("/api/assignments");
          if (response.ok) {
            const data = await response.json();
            setAssignments(data);
          }
        } catch (error) {
          console.error("Failed to fetch assignments:", error);
        } finally {
          setIsLoading(false);
        }
      };

      fetchAssignments();
    }
  }, [session, status, router]);

  if (status === "loading" || isLoading) {
    return <div className="flex items-center justify-center min-h-screen">Loading...</div>;
  }

  if (!session?.user) {
    return null;
  }

  return <AssignmentManagementList assignments={assignments} />;
}
