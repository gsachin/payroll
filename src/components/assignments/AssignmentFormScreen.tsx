"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";

type Employee = {
  id: string;
  name: string;
  employeeCode?: string | null;
  mobileNumber?: string | null;
  designation?: string | null;
  organizationName?: string | null;
};

type Client = {
  id: string;
  name: string;
};

type Project = {
  id: string;
  name: string;
  status?: string | null;
  clientId?: string | null;
  client?: { id: string; name: string } | null;
  city?: string | null;
  state?: string | null;
};

type RoleOption = {
  id: string;
  name: string;
};

export default function AssignmentFormScreen({
  clients,
  projects,
  roles,
  employees,
}: {
  clients: Client[];
  projects: Project[];
  roles: RoleOption[];
  employees: Employee[];
}) {
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);

  const [selectedClientId, setSelectedClientId] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [selectedRoleId, setSelectedRoleId] = useState("");
  const [selectedSupervisorId, setSelectedSupervisorId] = useState("");
  const [status, setStatus] = useState("ACTIVE");
  const [allocationPercent, setAllocationPercent] = useState(100);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState("");
  const [billRateOverride, setBillRateOverride] = useState("");
  const [costRateOverride, setCostRateOverride] = useState("");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const filteredProjects = useMemo(() => {
    if (!selectedClientId) return projects;
    return projects.filter(
      (project) =>
        project.clientId === selectedClientId ||
        project.client?.id === selectedClientId,
    );
  }, [projects, selectedClientId]);

  const selectedProject = useMemo(
    () => projects.find((project) => project.id === selectedProjectId) ?? null,
    [projects, selectedProjectId],
  );

  const availableEmployees = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    return employees.filter((employee) => {
      const matchesSearch =
        !normalized ||
        [
          employee.name,
          employee.designation ?? "",
          employee.employeeCode ?? "",
          employee.mobileNumber ?? "",
        ].some((value) => value.toLowerCase().includes(normalized));
      return !selectedIds.includes(employee.id) && matchesSearch;
    });
  }, [employees, search, selectedIds]);

  const selectedEmployees = useMemo(
    () => employees.filter((employee) => selectedIds.includes(employee.id)),
    [employees, selectedIds],
  );

  const toggleEmployee = (employeeId: string) => {
    setSelectedIds((current) =>
      current.includes(employeeId)
        ? current.filter((id) => id !== employeeId)
        : [...current, employeeId],
    );
  };

  const clearSelection = () => setSelectedIds([]);

  const saveAssignment = async () => {
    if (!selectedProjectId || selectedIds.length === 0) return;

    try {
      const response = await fetch(
        `/api/projects/${selectedProjectId}/assignments`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            employeeIds: selectedIds,
            supervisorId: selectedSupervisorId || null,
            startDate: startDate || null,
            endDate: endDate || null,
            jobRoleId: selectedRoleId || null,
            allocationPercent: Number(allocationPercent) || 100,
            billRateOverride:
              billRateOverride !== "" ? Number(billRateOverride) : null,
            costRateOverride:
              costRateOverride !== "" ? Number(costRateOverride) : null,
            status,
          }),
        },
      );

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data?.error || "Failed to save assignment");
      }

      router.push("/dashboard/assignments");
    } catch (error) {
      console.error(error);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <nav className="text-sm text-slate-500">
            <Link
              href="/dashboard/assignments"
              className="font-medium text-slate-500 hover:text-slate-700"
            >
              Assignment
            </Link>
            <span className="mx-2">›</span>
            <span className="font-medium text-slate-700">Add Assignment</span>
          </nav>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
            Add Assignment
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Create an assignment and allocate selected employees to the project.
          </p>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-card">
        <div className="grid gap-6 sm:grid-cols-3">
          <Select
            label="Client"
            name="client"
            value={selectedClientId}
            onChange={(event) => {
              setSelectedClientId(event.target.value);
              setSelectedProjectId("");
            }}
            options={[
              { value: "", label: "Select Client" },
              ...clients.map((client) => ({
                value: client.id,
                label: client.name,
              })),
            ]}
          />

          <Select
            label="Project"
            name="project"
            value={selectedProjectId}
            onChange={(event) => setSelectedProjectId(event.target.value)}
            options={[
              { value: "", label: "Select Project" },
              ...filteredProjects.map((project) => ({
                value: project.id,
                label: project.name,
              })),
            ]}
          />

          <Select
            label="Role"
            name="role"
            value={selectedRoleId}
            onChange={(event) => setSelectedRoleId(event.target.value)}
            options={[
              { value: "", label: "Select Role" },
              ...roles.map((role) => ({ value: role.id, label: role.name })),
            ]}
          />

          <Select
            label="Status"
            name="status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            options={[
              { value: "ACTIVE", label: "Active" },
              { value: "INACTIVE", label: "Inactive" },
              { value: "COMPLETED", label: "Completed" },
            ]}
          />

          <Input
            label="Allocation Percent"
            type="number"
            min={0}
            max={100}
            value={allocationPercent}
            onChange={(event) =>
              setAllocationPercent(Number(event.target.value) || 0)
            }
          />
          <Input
            label="Start Date"
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
          />
          <Input
            label="End Date"
            type="date"
            value={endDate}
            onChange={(event) => setEndDate(event.target.value)}
          />
          <Input
            label="Bill Rate Override"
            type="number"
            value={billRateOverride}
            onChange={(event) => setBillRateOverride(event.target.value)}
          />
          <Input
            label="Cost Rate Override"
            type="number"
            value={costRateOverride}
            onChange={(event) => setCostRateOverride(event.target.value)}
          />
        </div>
      </div>

      <div className="grid gap-6 sm:grid-cols-12">
        <div className="rounded-lg bg-white shadow-card border border-slate-200 p-4 sm:col-span-7">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Available Employees
            </h3>
            <span className="rounded-full bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white">
              {availableEmployees.length}
            </span>
          </div>

          <div className="mt-4 space-y-3">
            <Input
              placeholder="Search employees..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="h-[44px]"
            />

            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-3 text-left"> </th>
                    <th className="px-3 py-3 text-left">Employee</th>
                    <th className="px-3 py-3 text-left">Role</th>
                    <th className="px-3 py-3 text-left">Mobile</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {availableEmployees.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-3 py-5 text-center text-sm text-slate-500"
                      >
                        No employees available.
                      </td>
                    </tr>
                  ) : (
                    availableEmployees.map((employee) => (
                      <tr key={employee.id} className="text-slate-700">
                        <td className="px-3 py-3">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(employee.id)}
                            onChange={() => toggleEmployee(employee.id)}
                            className="h-4 w-4 rounded border-slate-300 text-blue-600"
                          />
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-medium text-slate-900">
                            {employee.name}
                          </div>
                          <div className="text-xs text-slate-500">
                            {employee.employeeCode ?? "-"}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          {employee.designation ?? "-"}
                        </td>
                        <td className="px-3 py-3">
                          {employee.mobileNumber ?? "-"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="rounded-lg border shadow-card border-slate-200 bg-white p-4 sm:col-span-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Selected Employees
            </h3>
            <button
              type="button"
              onClick={clearSelection}
              className="text-sm font-medium text-sky-600"
            >
              Clear All
            </button>
          </div>

          <div className="my-4 space-y-2">
            {selectedEmployees.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 px-3 py-5 text-center text-sm text-slate-500">
                No employees selected.
              </div>
            ) : (
              selectedEmployees.map((employee) => (
                <div
                  key={employee.id}
                  className="flex items-center justify-between rounded-lg border border-slate-100 p-3"
                >
                  <div>
                    <div className="font-medium text-slate-900">
                      {employee.name}
                    </div>
                    <div className="text-xs text-slate-500">
                      {employee.employeeCode ?? "-"}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleEmployee(employee.id)}
                    className="text-slate-400 hover:text-slate-600"
                  >
                    ✕
                  </button>
                </div>
              ))
            )}
          </div>
          <Select
            label="Supervisor / Site Incharge (Optional)"
            name="supervisor"
            value={selectedSupervisorId}
            onChange={(event) => setSelectedSupervisorId(event.target.value)}
            options={[
              { value: "", label: "Select Supervisor" },
              ...employees.map((employee) => ({
                value: employee.id,
                label: employee.name,
              })),
            ]}
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-card">
        <div className="text-sm text-slate-600">
          {selectedProject
            ? `${selectedProject.name} • ${selectedProject.client?.name ?? "Client"}`
            : "Select a project to save assignment"}
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="secondary"
            type="button"
            onClick={() => router.push("/dashboard/assignments")}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={saveAssignment}
            disabled={!selectedProjectId || selectedIds.length === 0}
          >
            Save Assignment
          </Button>
        </div>
      </div>
    </div>
  );
}
