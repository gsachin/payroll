"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import AssignmentActionsMenu from "@/components/assignments/AssignmentActionsMenu";
import AssignedEmployeesPopover from "@/components/assignments/AssignedEmployeesPopover";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";

type AssignmentRow = {
  id: string;
  status: string;
  startDate?: Date | string | null;
  endDate?: Date | string | null;
  billRateOverride?: number | null;
  costRateOverride?: number | null;
  project: { id: string; name: string; status?: string | null };
  client: { id: string; name: string };
  jobRole?: { id: string; name: string } | null;
  supervisor?: { id: string; name: string } | null;
  employees: Array<{
    employee: { id: string; name: string | null };
    allocationPercent?: number | null;
  }>;
};

type ClientRecord = { id: string; name: string };
type ProjectRecord = {
  id: string;
  name: string;
  clientId?: string | null;
  client?: { id?: string | null; name?: string } | null;
};

const statusOptions = [
  { value: "", label: "Select Status" },
  { value: "ACTIVE", label: "Active" },
  { value: "INACTIVE", label: "Inactive" },
  { value: "COMPLETED", label: "Completed" },
];

export default function AssignmentManagementList({
  assignments,
  title = "Assignments",
  subtitle = "Track project staffing, role assignments, and workforce allocation.",
  addAssignmentHref = "/dashboard/assignments/add",
}: {
  assignments: AssignmentRow[];
  title?: string;
  subtitle?: string;
  addAssignmentHref?: string;
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [clientFilter, setClientFilter] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [clients, setClients] = useState<{ value: string; label: string }[]>(
    [],
  );
  const [allProjects, setAllProjects] = useState<ProjectRecord[]>([]);

  // Fetch clients and projects
  useEffect(() => {
    let mounted = true;

    async function loadData() {
      try {
        const [clientsRes, projectsRes] = await Promise.all([
          fetch("/api/clients"),
          fetch("/api/projects"),
        ]);

        if (!clientsRes.ok || !projectsRes.ok) return;

        const clientsData = (await clientsRes.json()) as ClientRecord[];
        const projectsData = (await projectsRes.json()) as ProjectRecord[];

        if (!mounted) return;

        setClients([
          { value: "", label: "All Clients" },
          ...clientsData.map((client) => ({
            value: client.id,
            label: client.name,
          })),
        ]);
        setAllProjects(projectsData);
      } catch (err) {
        console.error(err);
      }
    }

    loadData();
    return () => {
      mounted = false;
    };
  }, []);

  // Get projects available for the selected client
  const availableProjects = clientFilter
    ? allProjects.filter((project) => {
        const clientId = project.clientId ?? project.client?.id ?? null;
        return clientId === clientFilter;
      })
    : allProjects;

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
    setProjectFilter("");
  };

  // Simple filter without useMemo
  const filteredAssignments = assignments.filter((assignment) => {
    const normalizedSearch = search.trim().toLowerCase();
    const employeeNames = assignment.employees
      .map((entry) => entry.employee.name ?? "")
      .join(" ");
    const matchesSearch =
      !normalizedSearch ||
      [
        assignment.project.name,
        assignment.client.name,
        assignment.jobRole?.name ?? "",
        employeeNames,
        assignment.supervisor?.name ?? "",
      ].some((value) => value.toLowerCase().includes(normalizedSearch));

    const matchesStatus =
      !statusFilter || (assignment.status ?? "") === statusFilter;
    const matchesClient =
      !clientFilter || (assignment.client?.id ?? "") === clientFilter;
    const matchesProject =
      !projectFilter || (assignment.project?.id ?? "") === projectFilter;
    return matchesSearch && matchesStatus && matchesClient && matchesProject;
  });

  const handleSearchChange = (value: string) => {
    setSearch(value);
  };

  const handleStatusFilterChange = (value: string) => {
    setStatusFilter(value);
  };

  const handleProjectFilterChange = (value: string) => {
    setProjectFilter(value);
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title={title}
        subtitle={subtitle}
        titleClassName="text-3xl tracking-normal"
        className="items-center"
        actions={
          <Link
            href={addAssignmentHref}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
          >
            <span className="text-lg leading-none">＋</span>
            Add Assignment
          </Link>
        }
      />

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-card">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 p-5">
          <div className="flex flex-1 items-center gap-3">
            <Input
              type="search"
              placeholder="Search by project, client, employee, role"
              className="h-[50px]"
              containerClassName="flex-1"
              value={search}
              onChange={(event) => handleSearchChange(event.target.value)}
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
              onChange={(event) =>
                handleProjectFilterChange(event.target.value)
              }
            />
            <Select
              label="Status"
              name="statusFilter"
              variant="filter"
              options={statusOptions}
              value={statusFilter}
              onChange={(event) => handleStatusFilterChange(event.target.value)}
            />
          </div>

          <Button variant="secondary" type="button" className="self-stretch">
            Export
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="sticky top-0 z-20 bg-slate-50">
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Project
                </th>
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Client
                </th>
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Role
                </th>
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Assigned Employees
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
              {filteredAssignments.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="p-8 text-center text-sm text-slate-500"
                  >
                    No assignments match the current search or filter.
                  </td>
                </tr>
              ) : (
                filteredAssignments.map((assignment) => {
                  const statusClasses =
                    assignment.status === "ACTIVE"
                      ? "bg-green-50 text-green-700"
                      : assignment.status === "COMPLETED"
                        ? "bg-blue-50 text-blue-700"
                        : assignment.status === "INACTIVE"
                          ? "bg-slate-200 text-slate-700"
                          : "bg-amber-50 text-amber-700";

                  return (
                    <tr
                      key={assignment.id}
                      className="border-b border-slate-200 hover:bg-slate-50"
                    >
                      <td className="px-4 py-3 text-sm text-slate-700">
                        <div className="font-medium text-slate-900">
                          {assignment.project.name}
                        </div>
                        <div className="text-xs text-slate-500">
                          {assignment.project.status ?? "PLANNING"}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-700">
                        {assignment.client.name}
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-700">
                        {assignment.jobRole?.name ?? "-"}
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-700">
                        <AssignedEmployeesPopover
                          employees={assignment.employees.map((entry) => ({
                            id: entry.employee.id,
                            name: entry.employee.name,
                          }))}
                        />
                      </td>
                      <td className="px-4 py-3 text-sm">
                        <span
                          className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${statusClasses}`}
                        >
                          {assignment.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm">
                        <AssignmentActionsMenu
                          assignmentId={assignment.id}
                          projectId={assignment.project.id}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="border-t border-slate-200 px-5 py-4 text-sm text-slate-600">
          Showing{" "}
          <span className="font-semibold">
            {filteredAssignments.length > 0 ? 1 : 0}
          </span>{" "}
          to{" "}
          <span className="font-semibold">{filteredAssignments.length}</span> of{" "}
          <span className="font-semibold">{filteredAssignments.length}</span>{" "}
          assignments
        </div>
      </div>
    </div>
  );
}
