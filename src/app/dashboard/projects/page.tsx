"use client";

import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import ProjectManagementList from "@/components/projects/ProjectManagementList";

export default function DashboardProjectsPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [projects, setProjects] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (status !== "loading") {
      if (!session?.user || (session.user.role !== "SUPER_ADMIN" && session.user.role !== "ADMIN")) {
        router.replace("/login");
        return;
      }

      const fetchProjects = async () => {
        try {
          const response = await fetch("/api/projects");
          if (response.ok) {
            const data = await response.json();
            setProjects(data);
          }
        } catch (error) {
          console.error("Failed to fetch projects:", error);
        } finally {
          setIsLoading(false);
        }
      };

      fetchProjects();
    }
  }, [session, status, router]);

  if (status === "loading" || isLoading) {
    return <div className="flex items-center justify-center min-h-screen">Loading...</div>;
  }

  if (!session?.user) {
    return null;
  }

  return <ProjectManagementList projects={projects} />;
}
