"use client";

import { Input } from "@/components/ui/Input";
import { StepHeader } from "@/components/employees/StepHeader";
import type { EmployeeStepProps } from "./types";

export function AddressInformation({
  formValues,
  handleChange,
}: EmployeeStepProps) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
      <StepHeader title="Address Information" step={3} />

      <div className="mt-8 grid gap-6 xl:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <p className="text-sm font-semibold text-slate-700">Address Type</p>
          <div className="mt-3 flex flex-col gap-3">
            {[
              { value: "PERMANENT", label: "Permanent Address" },
              { value: "CURRENT", label: "Current Address" },
            ].map((option) => (
              <button
                key={option.value}
                type="button"
                className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${
                  formValues.addressType === option.value
                    ? "border-sky-600 bg-sky-600 text-white"
                    : "border-slate-300 bg-white text-slate-700"
                }`}
                onClick={() => handleChange("addressType", option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-6 xl:col-span-2">
          <div className="grid gap-6 xl:grid-cols-2">
            <Input
              label="Address Line 1 *"
              name="addressLine1"
              placeholder="Enter address line 1"
              value={formValues.addressLine1}
              onChange={(event) =>
                handleChange("addressLine1", event.target.value)
              }
            />
            <Input
              label="Address Line 2"
              name="addressLine2"
              placeholder="Enter address line 2"
              value={formValues.addressLine2}
              onChange={(event) =>
                handleChange("addressLine2", event.target.value)
              }
            />
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <Input
              label="City / Town *"
              name="city"
              placeholder="Enter city"
              value={formValues.city}
              onChange={(event) => handleChange("city", event.target.value)}
            />
            <Input
              label="State *"
              name="state"
              placeholder="Select state"
              value={formValues.state}
              onChange={(event) => handleChange("state", event.target.value)}
            />
            <Input
              label="Pincode *"
              name="pincode"
              placeholder="Enter pincode"
              value={formValues.pincode}
              onChange={(event) => handleChange("pincode", event.target.value)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
