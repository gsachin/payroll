"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import ProjectActionsMenu from "@/components/projects/ProjectActionsMenu";

type ProjectRow = {
  id: string;
  name: string;
  code: string | null;
  status: string;
  client?: { name: string } | null;
};

export default function ProjectsPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (status !== "loading") {
      if (!session?.user || (session.user.role !== "SUPER_ADMIN" && session.user.role !== "ADMIN")) {
        router.replace("/login");
        return;
      }

      // Fetch projects
      const fetchProjects = async () => {
        try {
          const response = await fetch("/api/projects");
          if (response.ok) {
            const data = (await response.json()) as ProjectRow[];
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

  return (
    <div className="space-y-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-slate-900">Projects</h1>
          <p className="mt-2 text-base text-slate-600">Manage all projects across clients</p>
        </div>

        <Link
          href="/projects/add"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
        >
          <span className="text-lg leading-none">＋</span>
          Add Project
        </Link>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-card">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-5 text-left font-semibold">Project Name</th>
              <th className="px-4 py-5 text-left font-semibold">Code</th>
              <th className="px-4 py-5 text-left font-semibold">Client</th>
              <th className="px-4 py-5 text-left font-semibold">Status</th>
              <th className="px-4 py-5 text-left font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {projects.map((p) => (
              <tr key={p.id} className="text-sm text-slate-700">
                <td className="px-4 py-4">{p.name}</td>
                <td className="px-4 py-4">{p.code ?? "-"}</td>
                <td className="px-4 py-4">{p.client?.name ?? "-"}</td>
                <td className="px-4 py-4">{p.status}</td>
                <td className="px-4 py-4">
                  <div className="flex items-center gap-2">
                    <ProjectActionsMenu projectId={p.id} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
