"use client";

import Link from "next/link";
import { useActionState, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClientAction } from "@/features/clients/actions";

const initialState = {
  success: false,
  error: "",
  fieldErrors: {} as Record<string, string[]>,
};

const initialValues = {
  name: "",
  legalName: "",
  gstNumber: "",
  panNumber: "",
  businessType: "",
  industry: "",
  description: "",
  contactPersonName: "",
  designation: "",
  phoneNumber: "",
  email: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  pinCode: "",
  country: "India",
  website: "",
  notes: "",
};

export function AddClientForm() {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(
    createClientAction,
    initialState,
  );
  const [values, setValues] = useState(initialValues);

  useEffect(() => {
    if (state.success) {
      router.push("/dashboard/clients");
    }
  }, [state.success, router]);

  const fieldError = useMemo(
    () => (field: keyof typeof initialValues) => state?.fieldErrors?.[field]?.[0] ?? "",
    [state],
  );

  const handleChange = (
    event: React.ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >,
  ) => {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
  };

  return (
    <form action={formAction} className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-sm text-slate-500">
          <Link
            href="/dashboard/clients"
            className="font-medium text-slate-500 hover:text-slate-700"
          >
            Clients
          </Link>
          <span>›</span>
          <span className="font-medium text-slate-700">Add Client</span>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/clients"
            className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-card transition hover:bg-slate-50"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={pending}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-card transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-4 w-4"
            >
              <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
            {pending ? "Saving..." : "Save Client"}
          </button>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-card">
        <div className="mb-6 flex items-center justify-between gap-4">
          <div>
            <h1 className="text-4xl font-bold tracking-tight text-slate-900">
              Add Client
            </h1>
            <p className="mt-2 text-base text-slate-600">
              Enter client details to create a new client
            </p>
          </div>
        </div>

        {state?.error ? (
          <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {state.error}
          </div>
        ) : null}

        <div className="space-y-6">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white">
                1
              </div>
              <h2 className="text-lg font-semibold text-slate-900">
                Client Information
              </h2>
            </div>

            <div className="mt-5 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Client Name <span className="text-red-500">*</span>
                </label>
                <input
                  name="name"
                  value={values.name}
                  onChange={handleChange}
                  type="text"
                  placeholder="Enter client name"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
                {fieldError("name") ? (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldError("name")}
                  </p>
                ) : null}
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Legal / Company Name
                </label>
                <input
                  name="legalName"
                  value={values.legalName}
                  onChange={handleChange}
                  type="text"
                  placeholder="Enter legal or company name"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  GST Number
                </label>
                <input
                  name="gstNumber"
                  value={values.gstNumber}
                  onChange={handleChange}
                  type="text"
                  placeholder="Enter GST number"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  PAN Number
                </label>
                <input
                  name="panNumber"
                  value={values.panNumber}
                  onChange={handleChange}
                  type="text"
                  placeholder="Enter PAN number"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Business Type <span className="text-red-500">*</span>
                </label>
                <select
                  name="businessType"
                  value={values.businessType}
                  onChange={handleChange}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                >
                  <option value="">Select business type</option>
                  <option value="Contractor">Contractor</option>
                  <option value="Supplier">Supplier</option>
                  <option value="Consultant">Consultant</option>
                  <option value="Manufacturer">Manufacturer</option>
                </select>
                {fieldError("businessType") ? (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldError("businessType")}
                  </p>
                ) : null}
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Industry / Category <span className="text-red-500">*</span>
                </label>
                <select
                  name="industry"
                  value={values.industry}
                  onChange={handleChange}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                >
                  <option value="">Select industry or category</option>
                  <option value="Construction">Construction</option>
                  <option value="Manufacturing">Manufacturing</option>
                  <option value="Services">Services</option>
                  <option value="Logistics">Logistics</option>
                </select>
                {fieldError("industry") ? (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldError("industry")}
                  </p>
                ) : null}
              </div>

              <div className="md:col-span-2 xl:col-span-2">
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Description (Optional)
                </label>
                <textarea
                  name="description"
                  value={values.description}
                  onChange={handleChange}
                  rows={1}
                  placeholder="Enter a brief description about the client"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white">
                2
              </div>
              <h2 className="text-lg font-semibold text-slate-900">
                Primary Contact
              </h2>
            </div>

            <div className="mt-5 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Contact Person Name <span className="text-red-500">*</span>
                </label>
                <input
                  name="contactPersonName"
                  value={values.contactPersonName}
                  onChange={handleChange}
                  type="text"
                  placeholder="Enter contact person name"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
                {fieldError("contactPersonName") ? (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldError("contactPersonName")}
                  </p>
                ) : null}
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Designation
                </label>
                <input
                  name="designation"
                  value={values.designation}
                  onChange={handleChange}
                  type="text"
                  placeholder="Enter designation"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Phone Number <span className="text-red-500">*</span>
                </label>
                <div className="flex items-center overflow-hidden rounded-lg border border-slate-300 bg-white">
                  <div className="flex items-center justify-center border-r border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-700">
                    +91
                  </div>
                  <input
                    name="phoneNumber"
                    value={values.phoneNumber}
                    onChange={handleChange}
                    type="tel"
                    placeholder="Enter phone number"
                    className="w-full border-0 bg-transparent px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                  />
                </div>
                {fieldError("phoneNumber") ? (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldError("phoneNumber")}
                  </p>
                ) : null}
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Email Address <span className="text-red-500">*</span>
                </label>
                <input
                  name="email"
                  value={values.email}
                  onChange={handleChange}
                  type="email"
                  placeholder="Enter email address"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
                {fieldError("email") ? (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldError("email")}
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white">
                3
              </div>
              <h2 className="text-lg font-semibold text-slate-900">Address</h2>
            </div>

            <div className="mt-5 grid gap-5 md:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Address Line 1 <span className="text-red-500">*</span>
                </label>
                <input
                  name="addressLine1"
                  value={values.addressLine1}
                  onChange={handleChange}
                  type="text"
                  placeholder="Enter address line 1"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
                {fieldError("addressLine1") ? (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldError("addressLine1")}
                  </p>
                ) : null}
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Address Line 2
                </label>
                <input
                  name="addressLine2"
                  value={values.addressLine2}
                  onChange={handleChange}
                  type="text"
                  placeholder="Enter address line 2 (Optional)"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  City <span className="text-red-500">*</span>
                </label>
                <input
                  name="city"
                  value={values.city}
                  onChange={handleChange}
                  type="text"
                  placeholder="Enter city"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
                {fieldError("city") ? (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldError("city")}
                  </p>
                ) : null}
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  State <span className="text-red-500">*</span>
                </label>
                <select
                  name="state"
                  value={values.state}
                  onChange={handleChange}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                >
                  <option value="">Select state</option>
                  <option value="Delhi">Delhi</option>
                  <option value="Maharashtra">Maharashtra</option>
                  <option value="Karnataka">Karnataka</option>
                  <option value="Tamil Nadu">Tamil Nadu</option>
                </select>
                {fieldError("state") ? (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldError("state")}
                  </p>
                ) : null}
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  PIN Code <span className="text-red-500">*</span>
                </label>
                <input
                  name="pinCode"
                  value={values.pinCode}
                  onChange={handleChange}
                  type="text"
                  placeholder="Enter PIN code"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
                {fieldError("pinCode") ? (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldError("pinCode")}
                  </p>
                ) : null}
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Country <span className="text-red-500">*</span>
                </label>
                <select
                  name="country"
                  value={values.country}
                  onChange={handleChange}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                >
                  <option value="India">India</option>
                </select>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white">
                4
              </div>
              <h2 className="text-lg font-semibold text-slate-900">
                Additional Information (Optional)
              </h2>
            </div>

            <div className="mt-5 grid gap-5 md:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Website
                </label>
                <div className="flex items-center overflow-hidden rounded-lg border border-slate-300 bg-white">
                  <span className="flex items-center justify-center border-r border-slate-300 bg-slate-50 px-3 py-2.5 text-slate-500">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      className="h-4 w-4"
                    >
                      <circle cx="12" cy="12" r="9" />
                      <path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" />
                    </svg>
                  </span>
                  <input
                    name="website"
                    value={values.website}
                    onChange={handleChange}
                    type="url"
                    placeholder="Enter website URL"
                    className="w-full border-0 bg-transparent px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Notes
                </label>
                <textarea
                  name="notes"
                  value={values.notes}
                  onChange={handleChange}
                  rows={1}
                  placeholder="Add any notes about this client"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-700">
        <div className="flex items-center gap-2">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white">
            i
          </span>
          <span>
            You can always update these details later from the client profile.
          </span>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/clients"
            className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-card transition hover:bg-slate-50"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={pending}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-card transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-4 w-4"
            >
              <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
            {pending ? "Saving..." : "Save Client"}
          </button>
        </div>
      </div>
    </form>
  );
}
