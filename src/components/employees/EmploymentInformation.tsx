"use client";

import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { StepHeader } from "@/components/employees/StepHeader";
import type { EmployeeStepProps } from "./types";

const employmentTypeOptions = [
  { value: "", label: "Select type" },
  { value: "PERMANENT", label: "Permanent" },
  { value: "CONTRACT", label: "Contract" },
  { value: "TEMPORARY", label: "Temporary" },
];

const salaryTypeOptions = [
  { value: "", label: "Select salary type" },
  { value: "DAILY", label: "Daily" },
  { value: "MONTHLY", label: "Monthly" },
];

const statusOptions = [
  { value: "ACTIVE", label: "Active" },
  { value: "INACTIVE", label: "Inactive" },
];

export function EmploymentInformation({
  formValues,
  handleChange,
}: EmployeeStepProps) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-card">
      <StepHeader title="Employment Information" step={2} />

      <div className="mt-8 grid gap-6 xl:grid-cols-4">
        <Input
          label="Date of Joining *"
          name="joiningDate"
          type="date"
          value={formValues.joiningDate}
          onChange={(event) => handleChange("joiningDate", event.target.value)}
        />
        <Input
          label="Designation *"
          name="designation"
          placeholder="Select designation"
          value={formValues.designation}
          onChange={(event) => handleChange("designation", event.target.value)}
        />
        <Input
          label="Role / Category *"
          name="roleCategory"
          placeholder="Select role"
          value={formValues.roleCategory}
          onChange={(event) => handleChange("roleCategory", event.target.value)}
        />
        <Input
          label="Skill / Trade"
          name="skillTrade"
          placeholder="Select skill"
          value={formValues.skillTrade}
          onChange={(event) => handleChange("skillTrade", event.target.value)}
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-4">
        <Select
          label="Employment Type *"
          name="employmentType"
          options={employmentTypeOptions}
          value={formValues.employmentType}
          onChange={(event) =>
            handleChange("employmentType", event.target.value)
          }
        />
        <Input
          label="Daily Wage"
          name="dailyWage"
          type="number"
          min="0"
          placeholder="Enter daily wage"
          value={formValues.dailyWage}
          onChange={(event) => handleChange("dailyWage", event.target.value)}
        />
        <Input
          label="Overtime Rate"
          name="overtimeRate"
          type="number"
          min="0"
          placeholder="Enter overtime rate"
          value={formValues.overtimeRate}
          onChange={(event) => handleChange("overtimeRate", event.target.value)}
        />
        <Select
          label="Salary Type"
          name="salaryType"
          options={salaryTypeOptions}
          value={formValues.salaryType}
          onChange={(event) => handleChange("salaryType", event.target.value)}
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-4">
        <Input
          label="PF Number"
          name="pfNumber"
          placeholder="Enter PF number"
          value={formValues.pfNumber}
          onChange={(event) => handleChange("pfNumber", event.target.value)}
        />
        <Input
          label="ESI Number"
          name="esiNumber"
          placeholder="Enter ESI number"
          value={formValues.esiNumber}
          onChange={(event) => handleChange("esiNumber", event.target.value)}
        />
        <Input
          label="UAN Number"
          name="uanNumber"
          placeholder="Enter UAN number"
          value={formValues.uanNumber}
          onChange={(event) => handleChange("uanNumber", event.target.value)}
        />
        <Input
          label="Work Location"
          name="workLocation"
          placeholder="Select location"
          value={formValues.workLocation}
          onChange={(event) => handleChange("workLocation", event.target.value)}
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-4">
        <Input
          label="Supervisor / Reporting To"
          name="supervisor"
          placeholder="Select supervisor"
          value={formValues.supervisor}
          onChange={(event) => handleChange("supervisor", event.target.value)}
        />
        <Select
          label="Status"
          name="status"
          options={statusOptions}
          value={formValues.status}
          onChange={(event) => handleChange("status", event.target.value)}
        />
        <div />
        <div />
      </div>
    </div>
  );
}
