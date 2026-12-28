"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { StatCard } from "@/components/ui/StatCard";

type Employee = {
  id: string;
  name: string;
  employeeCode?: string | null;
  mobileNumber?: string | null;
  designation?: string | null;
  organizationName?: string | null;
};

type ProjectSummary = {
  id: string;
  name: string;
  status?: string | null;
  city?: string | null;
  state?: string | null;
  client?: { name: string } | null;
};

export default function AssignEmployeesPanel({
  project,
  initialEmployees,
}: {
  project: ProjectSummary;
  initialEmployees: Employee[];
}) {
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedSupervisor, setSelectedSupervisor] = useState<string | null>(
    null,
  );
  const [startDate, setStartDate] = useState<string>(
    new Date().toISOString().slice(0, 10),
  );

  const available = useMemo(() => {
    return initialEmployees.filter(
      (e) =>
        !selectedIds.includes(e.id) &&
        (e.name.toLowerCase().includes(search.toLowerCase()) ||
          (e.designation ?? "").toLowerCase().includes(search.toLowerCase())),
    );
  }, [initialEmployees, selectedIds, search]);

  const selected = useMemo(
    () => initialEmployees.filter((e) => selectedIds.includes(e.id)),
    [initialEmployees, selectedIds],
  );

  const total = initialEmployees.length;
  const assigned = selected.length;

  const toggle = (id: string) => {
    setSelectedIds((s) =>
      s.includes(id) ? s.filter((x) => x !== id) : [...s, id],
    );
  };

  const clearAll = () => setSelectedIds([]);

  const router = useRouter();

  const save = async () => {
    try {
      await fetch(`/api/projects/${project.id}/assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeIds: selectedIds,
          supervisorId: selectedSupervisor,
          startDate,
        }),
      });
      router.push("/dashboard/projects");
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <>
      <div className="space-y-6">
        <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-card">
          <div className="flex items-start gap-6">
            <div className="flex-1">
              <h2 className="text-xl font-semibold text-slate-900">
                {project.name}{" "}
                <span className="ml-3 inline-flex items-center rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">
                  {project.status ?? "Active"}
                </span>
              </h2>
              <div className="mt-2 text-sm text-slate-500">
                Client • {project.client?.name ?? "-"} • {project.city ?? ""},{" "}
                {project.state ?? ""}
              </div>
            </div>
            <div className="flex gap-4">
              <StatCard
                title="Total Employees"
                value={total}
                subtitle=""
                iconBgClassName="bg-slate-50"
                iconClassName="text-slate-700"
                icon={
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    className="h-full w-full"
                  >
                    <path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                  </svg>
                }
              />
              <StatCard
                title="Assigned Employees"
                value={assigned}
                subtitle=""
                iconBgClassName="bg-green-50"
                iconClassName="text-green-700"
                icon={
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    className="h-full w-full"
                  >
                    <path d="M12 12l-3-3 3-3 3 3-3 3z" />
                  </svg>
                }
              />
              <StatCard
                title="Available Employees"
                value={total - assigned}
                subtitle=""
                iconBgClassName="bg-amber-50"
                iconClassName="text-amber-700"
                icon={
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    className="h-full w-full"
                  >
                    <path d="M4 6h16" />
                  </svg>
                }
              />
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-12">
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-card sm:col-span-8">
          <h3 className="inline-flex mb-3 font-semibold gap-2 align-middle">
            {" "}
            Availabe Employees{" "}
            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white">
              1
            </div>
          </h3>
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-1">
              <Input
                placeholder="Search employees..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="h-[50]"
                containerClassName="flex-1"
              />
              <Select
                label="Role"
                variant="filter"
                options={[{ value: "", label: "All Trades" }]}
                name="Role"
              />
              <Select
                label="Status"
                variant="filter"
                options={[
                  { value: "AVAILABLE", label: "Available" },
                  { value: "ASSIGNED", label: "Assigned" },
                ]}
                name="Status"
              />
            </div>
          </div>

          <div className="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-white">
            <table className="bg-white min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-slate-500 ">
                <tr>
                  <th className="px-4 py-3 text-left"> </th>
                  <th className="px-4 py-3 text-left">Employee</th>
                  <th className="px-4 py-3 text-left">Trade / Skill</th>
                  <th className="px-4 py-3 text-left">Experience</th>
                  <th className="px-4 py-3 text-left">Mobile</th>
                  <th className="px-4 py-3 text-left">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {available.map((e) => (
                  <tr key={e.id} className="text-slate-700">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(e.id)}
                        onChange={() => toggle(e.id)}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{e.name}</div>
                      <div className="text-xs text-slate-500">
                        {e.employeeCode ?? ""}
                      </div>
                    </td>
                    <td className="px-4 py-3">{e.designation ?? "-"}</td>
                    <td className="px-4 py-3">-</td>
                    <td className="px-4 py-3">{e.mobileNumber ?? "-"}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">
                        Available
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex items-center justify-between">
            <div className="text-sm text-slate-500">
              Showing 1 to {Math.min(5, available.length)} of {available.length}{" "}
              employees
            </div>
            <div className="inline-flex items-center gap-1">
              <button className="rounded-md px-3 py-1 border border-slate-200 bg-white">
                ◀
              </button>
              <button className="rounded-md px-3 py-1 border border-slate-200 bg-white">
                1
              </button>
              <button className="rounded-md px-3 py-1 border border-slate-200 bg-white">
                2
              </button>
              <button className="rounded-md px-3 py-1 border border-slate-200 bg-white">
                ▶
              </button>
            </div>
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-card sm:col-span-4">
          <div className=" ">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Selected Employees{" "}
                <span className="ml-2 text-xs text-slate-500">
                  {selected.length}
                </span>
              </h3>
              <button onClick={clearAll} className="text-sm text-sky-600">
                Clear All
              </button>
            </div>

            <div className="mt-4 space-y-2">
              {selected.map((e) => (
                <div
                  key={e.id}
                  className="flex items-center justify-between rounded-lg border border-slate-100 p-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-700">
                      {e.name
                        .split(" ")
                        .map((n) => n[0])
                        .slice(0, 2)
                        .join("")}
                    </div>
                    <div>
                      <div className="font-medium">{e.name}</div>
                      <div className="text-xs text-slate-500">
                        {e.employeeCode}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => toggle(e.id)}
                    className="text-slate-400"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>

          <h4 className="text-sm font-semibold text-slate-900">
            Assignment Details
          </h4>
          <div className="mt-4 space-y-3">
            <div>
              <div className="text-xs text-slate-500">Client</div>
              <div className="font-medium">{project.client?.name ?? "-"}</div>
            </div>

            <div>
              <Select
                label="Project"
                variant="default"
                options={[{ value: project.id, label: project.name }]}
                name="project"
                value={project.id}
                onChange={() => {}}
              />
            </div>

            <div>
              <Select
                label="Supervisor / Site Incharge (Optional)"
                variant="default"
                options={[
                  { value: "", label: "Select Supervisor" },
                  ...initialEmployees.map((emp) => ({
                    value: emp.id,
                    label: emp.name,
                  })),
                ]}
                name="supervisor"
                value={selectedSupervisor ?? ""}
                onChange={(event) => setSelectedSupervisor(event.target.value)}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Start Date *
              </label>
              <input
                type="date"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
              <p className="mt-1 text-xs text-slate-500">
                Employees will be assigned to this project from this date.
              </p>
            </div>

            <div className="">
              <div className=" grid gap-2">
                <Button
                  variant="secondary"
                  onClick={() => {
                    window.history.back();
                  }}
                >
                  Back
                </Button>
                <Button onClick={save} disabled={selected.length === 0}>
                  Save Assignment
                </Button>
                <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-slate-700">
                  Note: Assigned employees will be included in attendance,
                  payroll and reports for this project.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
