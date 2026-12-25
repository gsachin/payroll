"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { PageHeader } from "@/components/ui/PageHeader";

type RoleRow = {
  id: string;
  code: string;
  name: string;
  grade?: string | null;
  billRate?: number | null;
  costRate?: number | null;
  status?: string | null;
};

const statusOptions = [
  { value: "", label: "Select Status" },
  { value: "ACTIVE", label: "Active" },
  { value: "INACTIVE", label: "Inactive" },
];

export default function RoleManagementList({ roles }: { roles: RoleRow[] }) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const filteredRoles = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return roles.filter((role) => {
      const matchesSearch =
        !normalizedSearch ||
        [role.code, role.name, role.grade ?? "", role.status ?? ""].some(
          (value) => value.toLowerCase().includes(normalizedSearch),
        );

      const matchesStatus =
        !statusFilter || (role.status ?? "").toUpperCase() === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [roles, search, statusFilter]);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Roles"
        subtitle="Manage roles and designations"
        titleClassName="text-3xl tracking-normal"
        className="items-center"
        actions={
          <Link
            href="/dashboard/roles/add"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
          >
            <span className="text-lg leading-none">＋</span>
            Add Role
          </Link>
        }
      />

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-card">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 p-5">
          <div className="flex flex-1 items-center gap-3">
            <Input
              type="search"
              placeholder="Search by role code or name"
              className="h-[50px]"
              containerClassName="flex-1"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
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
                  Role Code
                </th>
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Role Name
                </th>
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Grade / Level
                </th>
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Bill Rate
                </th>
                <th className="border-b border-slate-200 px-4 py-5 text-left text-sm font-semibold text-slate-500">
                  Cost Rate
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
              {filteredRoles.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-sm text-slate-500">
                    No roles match the current search or filter.
                  </td>
                </tr>
              ) : (
                filteredRoles.map((role) => (
                  <tr
                    key={role.id}
                    className="h-16 border-b border-slate-200 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    <td className="px-4 py-3">{role.code}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {role.name}
                    </td>
                    <td className="px-4 py-3">{role.grade ?? "-"}</td>
                    <td className="px-4 py-3">{role.billRate ?? 0}</td>
                    <td className="px-4 py-3">{role.costRate ?? 0}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
                          (role.status ?? "ACTIVE").toUpperCase() === "ACTIVE"
                            ? "bg-green-50 text-green-700"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {role.status ?? "ACTIVE"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/dashboard/roles/${role.id}/edit`}
                          className="rounded-md bg-white p-2 text-slate-500 hover:bg-slate-50"
                        >
                          Edit
                        </Link>
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch(`/api/roles/${role.id}`, {
                              method: "DELETE",
                            });
                            window.location.reload();
                          }}
                          className="rounded-md bg-white p-2 text-red-500 hover:bg-slate-50"
                        >
                          Delete
                        </button>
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
          <span className="font-semibold">{filteredRoles.length > 0 ? 1 : 0}</span>{" "}
          to <span className="font-semibold">{filteredRoles.length}</span> of{" "}
          <span className="font-semibold">{filteredRoles.length}</span> roles
        </div>
      </div>
    </div>
  );
}
