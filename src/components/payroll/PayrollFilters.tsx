"use client";

import type { ReactNode } from "react";
import { Select } from "@/components/ui/Select";

type FilterOption = { value: string; label: string };

type PayrollFiltersProps = {
  client: string;
  project: string;
  month: string;
  status: string;
  clientOptions: FilterOption[];
  projectOptions: FilterOption[];
  monthOptions: FilterOption[];
  statusOptions: FilterOption[];
  onClientChange: (value: string) => void;
  onProjectChange: (value: string) => void;
  onMonthChange: (value: string) => void;
  onStatusChange: (value: string) => void;
  search?: string;
  searchPlaceholder?: string;
  onSearchChange?: (value: string) => void;
  actions?: ReactNode;
};

function SearchIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className="h-4 w-4"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </svg>
  );
}

export default function PayrollFilters({
  client,
  project,
  month,
  status,
  clientOptions,
  projectOptions,
  monthOptions,
  statusOptions,
  onClientChange,
  onProjectChange,
  onMonthChange,
  onStatusChange,
  search,
  searchPlaceholder = "Search...",
  onSearchChange,
  actions,
}: PayrollFiltersProps) {
  const hasSearch = onSearchChange !== undefined;

  return (
    <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-card sm:grid-cols-2 xl:grid-cols-6">
      <Select
        label="Select Client"
        name="payrollClient"
        variant="filter"
        value={client}
        onChange={(event) => onClientChange(event.target.value)}
        options={clientOptions}
      />
      <Select
        label="Select Project"
        name="payrollProject"
        variant="filter"
        value={project}
        onChange={(event) => onProjectChange(event.target.value)}
        options={projectOptions}
      />
      <Select
        label="Select Month"
        name="payrollMonth"
        variant="filter"
        value={month}
        onChange={(event) => onMonthChange(event.target.value)}
        options={monthOptions}
      />
      <Select
        label="Select Status"
        name="payrollStatus"
        variant="filter"
        value={status}
        onChange={(event) => onStatusChange(event.target.value)}
        options={statusOptions}
      />
      {hasSearch && (
        <div className="relative">
          <label htmlFor="payrollFilterSearch" className="sr-only">
            Search employee
          </label>
          <SearchIcon />
          <input
            id="payrollFilterSearch"
            value={search ?? ""}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder={searchPlaceholder}
            className="h-[50px] w-full rounded-lg border border-slate-200 bg-white pl-10 pr-3 text-sm font-medium text-slate-900 outline-none placeholder:text-slate-400 focus:border-slate-300 focus:ring-2 focus:ring-slate-100"
          />
        </div>
      )}
      {actions ? (
        <div className="flex items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}
