"use client";

import { useMemo, useState, useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { PageHeader } from "@/components/ui/PageHeader";
import ProjectActionsMenu from "@/components/projects/ProjectActionsMenu";

type ProjectRow = {
  id: string;
  name: string;
  code?: string | null;
  client?: { id: string; name: string } | null;
  status?: string | null;
};

type ClientRecord = { id: string; name: string };

const statusOptions = [
  { value: "", label: "Select Status" },
  { value: "PLANNING", label: "Planning" },
  { value: "ACTIVE", label: "Active" },
  { value: "COMPLETED", label: "Completed" },
  { value: "ON_HOLD", label: "On Hold" },
  { value: "CANCELLED", label: "Cancelled" },
];

export default function ProjectManagementList({
  projects,
  title = "Projects",
  subtitle = "Manage all projects across clients",
  addProjectHref = "/dashboard/projects/add",
}: {
  projects: ProjectRow[];
  title?: string;
  subtitle?: string;
  addProjectHref?: string;
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [clientFilter, setClientFilter] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [clients, setClients] = useState<{ value: string; label: string }[]>(
    [],
  );

  // Fetch clients
  useEffect(() => {
    let mounted = true;
    async function loadClients() {
      try {
        const res = await fetch("/api/clients");
        if (!res.ok) return;

        const data = (await res.json()) as ClientRecord[];
        if (!mounted) return;

        setClients([
          { value: "", label: "All Clients" },
          ...data.map((client) => ({ value: client.id, label: client.name })),
        ]);
      } catch (err) {
        console.error(err);
      }
    }

    loadClients();
    return () => {
      mounted = false;
    };
  }, []);

  // Get projects available for the selected client
  const availableProjects = clientFilter
    ? projects.filter((project) => project.client?.id === clientFilter)
    : projects;

  const projectOptions = [
    { value: "", label: "All Projects" },
    ...availableProjects.map((project) => ({
      value: project.id,
      label: project.name,
    })),
  ];

  // Reset project filter when client changes
  const handleClientFilterChange = (value: string) => {
    setClientFilter(value);
    setProjectFilter(""); // Reset project filter
  };

  const filteredProjects = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return projects.filter((project) => {
      const matchesSearch =
        !normalizedSearch ||
        [
          project.name,
          project.code ?? "",
          project.client?.name ?? "",
          project.status ?? "",
        ].some((value) => value.toLowerCase().includes(normalizedSearch));

      const matchesStatus =
        !statusFilter || (project.status ?? "") === statusFilter;
      const matchesClient =
        !clientFilter || (project.client?.id ?? "") === clientFilter;
      const matchesProject =
        !projectFilter || (project.id ?? "") === projectFilter;

      return matchesSearch && matchesStatus && matchesClient && matchesProject;
    });
  }, [projects, search, statusFilter, clientFilter, projectFilter]);

  return (
    <div className="space-y-8">
      <PageHeader
        title={title}
        subtitle={subtitle}
        titleClassName="text-3xl tracking-normal"
        className="items-center"
        actions={
          <Link
            href={addProjectHref}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
          >
            <span className="text-lg leading-none">＋</span>
            Add Project
          </Link>
        }
      />

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-card">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 p-5">
          <div className="flex flex-1 items-center gap-3">
            <Input
              type="search"
              placeholder="Search by project, code, client"
              className="h-[50px]"
              containerClassName="flex-1"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
              }}
            />
            <Select
              label="Client"
              name="clientFilter"
              variant="filter"
              options={clients}
              value={clientFilter}
              onChange={(event) => handleClientFilterChange(event.target.value)}
            />
            <Select
              label="Project"
              name="projectFilter"
              variant="filter"
              options={projectOptions}
              value={projectFilter}
              onChange={(event) => {
                setProjectFilter(event.target.value);
              }}
            />
            <Select
              label="Status"
              name="statusFilter"
              variant="filter"
              options={statusOptions}
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value);
              }}
            />
          </div>

          <Button variant="secondary" type="button" className="self-stretch">
            Export
          </Button>
        </div>

        <div className="max-h-[386px] overflow-auto">
          <table className="w-full min-w-[900px] border-collapse">
            <thead>
              <tr className="sticky top-0 z-20 bg-slate-50">
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Project Name
                </th>
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Code
                </th>
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Client
                </th>
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Status
                </th>
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredProjects.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-sm text-slate-500">
                    No projects match the current search or filter.
                  </td>
                </tr>
              ) : (
                filteredProjects.map((project) => (
                  <tr
                    key={project.id}
                    className="h-16 border-b border-slate-200 hover:bg-slate-50"
                  >
                    <td className="px-4 py-3 text-sm font-medium text-slate-900">
                      {project.name}
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-700">
                      {project.code ?? "-"}
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-700">
                      {project.client?.name ?? "-"}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <span
                        className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
                          project.status === "ACTIVE"
                            ? "bg-green-50 text-green-700"
                            : project.status === "COMPLETED"
                              ? "bg-blue-50 text-blue-700"
                              : project.status === "ON_HOLD"
                                ? "bg-amber-50 text-amber-700"
                                : project.status === "CANCELLED"
                                  ? "bg-red-50 text-red-700"
                                  : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {project.status ?? "PLANNING"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <div className="flex items-center gap-2">
                        <ProjectActionsMenu projectId={project.id} />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="border-t border-slate-200 px-5 py-4 text-sm text-slate-600">
          Showing{" "}
          <span className="font-semibold">
            {filteredProjects.length > 0 ? 1 : 0}
          </span>{" "}
          to <span className="font-semibold">{filteredProjects.length}</span> of{" "}
          <span className="font-semibold">{filteredProjects.length}</span>{" "}
          projects
        </div>
      </div>
    </div>
  );
}
