"use client";

import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { StepHeader } from "@/components/employees/StepHeader";
import type { EmployeeStepProps } from "./types";

const genderOptions = [
  { value: "", label: "Select gender" },
  { value: "MALE", label: "Male" },
  { value: "FEMALE", label: "Female" },
  { value: "OTHER", label: "Other" },
];

const maritalStatusOptions = [
  { value: "", label: "Select status" },
  { value: "SINGLE", label: "Single" },
  { value: "MARRIED", label: "Married" },
  { value: "DIVORCED", label: "Divorced" },
];

const bloodGroupOptions = [
  { value: "", label: "Select blood group" },
  { value: "A+", label: "A+" },
  { value: "A-", label: "A-" },
  { value: "B+", label: "B+" },
  { value: "B-", label: "B-" },
  { value: "O+", label: "O+" },
  { value: "O-", label: "O-" },
  { value: "AB+", label: "AB+" },
  { value: "AB-", label: "AB-" },
];

const nationalityOptions = [
  { value: "INDIAN", label: "Indian" },
  { value: "OTHER", label: "Other" },
];

export function PersonalInformation({
  formValues,
  handleChange,
  getFieldError,
}: EmployeeStepProps) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-card">
      <StepHeader title="Personal Information" step={1} />

      <div className="mt-8 grid gap-4 xl:grid-cols-4">
        <Input
          label="Full Name *"
          name="fullName"
          placeholder="Enter full name"
          value={formValues.fullName}
          onChange={(event) => handleChange("fullName", event.target.value)}
          error={getFieldError("fullName")}
        />

        <Input
          label="Employee Code *"
          name="employeeCode"
          placeholder="Auto-generated (AUTO-YYYY-NNN)"
          value={formValues.employeeCode}
          disabled
        />

        <Input
          label="Date of Birth *"
          name="dob"
          type="date"
          value={formValues.dob}
          onChange={(event) => handleChange("dob", event.target.value)}
          error={getFieldError("dob")}
        />

        <Select
          label="Gender *"
          name="gender"
          options={genderOptions}
          value={formValues.gender}
          onChange={(event) => handleChange("gender", event.target.value)}
          error={getFieldError("gender")}
        />

        <div className="row-span-3 space-y-2">
          <label className="block text-sm font-medium text-slate-700">
            Photo
          </label>
          <div className="flex h-[250px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-blue-50 text-3xl font-light text-blue-600">
              +
            </div>
            <p className="mt-4 text-base font-semibold text-blue-600">
              Upload Photo
            </p>
            <p className="mt-1 text-xs text-slate-500">
              JPG, PNG (Max size 2MB)
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-medium text-slate-700">
            Mobile Number *
          </label>
          <div className="flex h-12 overflow-hidden rounded-xl border border-slate-300 bg-white">
            <span className="flex w-20 items-center justify-center border-r border-slate-300 text-sm font-medium text-slate-700">
              +91
            </span>
            <Input
              className="flex-1 rounded-none border-0 shadow-none focus:ring-0"
              name="mobileNumber"
              type="tel"
              placeholder="Enter mobile number"
              value={formValues.mobileNumber}
              onChange={(event) =>
                handleChange("mobileNumber", event.target.value)
              }
              error={getFieldError("mobileNumber")}
            />
          </div>
        </div>

        <Input
          label="Email ID *"
          name="email"
          type="email"
          placeholder="Enter email address"
          value={formValues.email}
          onChange={(event) => handleChange("email", event.target.value)}
          error={getFieldError("email")}
        />

        <Input
          label="Aadhaar Number *"
          name="aadhaarNumber"
          placeholder="Enter aadhaar number"
          value={formValues.aadhaarNumber}
          onChange={(event) =>
            handleChange("aadhaarNumber", event.target.value)
          }
          error={getFieldError("aadhaarNumber")}
        />

        <Input
          label="PAN Number *"
          name="panNumber"
          placeholder="Enter PAN number"
          value={formValues.panNumber}
          onChange={(event) => handleChange("panNumber", event.target.value)}
          error={getFieldError("panNumber")}
        />

        <Input
          label="Father / Husband Name"
          name="fatherName"
          placeholder="Enter name"
          value={formValues.fatherName}
          onChange={(event) => handleChange("fatherName", event.target.value)}
        />

        <Select
          label="Marital Status"
          name="maritalStatus"
          options={maritalStatusOptions}
          value={formValues.maritalStatus}
          onChange={(event) =>
            handleChange("maritalStatus", event.target.value)
          }
        />

        <Select
          label="Blood Group"
          name="bloodGroup"
          options={bloodGroupOptions}
          value={formValues.bloodGroup}
          onChange={(event) => handleChange("bloodGroup", event.target.value)}
        />

        <Select
          label="Nationality"
          name="nationality"
          options={nationalityOptions}
          value={formValues.nationality}
          onChange={(event) => handleChange("nationality", event.target.value)}
        />
      </div>
    </div>
  );
}
