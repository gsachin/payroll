"use client";

import Link from "next/link";
import { useActionState, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createProjectAction } from "@/features/projects/actions";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/ToastProvider";

type UserOption = { id: string; name: string };

type Props = {
  clientId?: string;
  clientName?: string;
  users?: UserOption[];
  clientOptions?: { id: string; name: string }[];
  redirectPath?: string;
};

type CreateProjectState = Awaited<ReturnType<typeof createProjectAction>>;

const initialState: CreateProjectState = {
  success: false,
  error: "",
  fieldErrors: {} as Record<string, string[]>,
};

export default function AddProjectForm({
  clientId = "",
  clientName = "",
  users = [],
  clientOptions = [],
  redirectPath,
}: Props) {
  const router = useRouter();
  const toast = useToast();
  const runCreateProjectAction = async (
    previousState: CreateProjectState,
    formData: FormData,
  ) => {
    try {
      const result = await createProjectAction(previousState, formData);
      if (result.success) {
        toast.success("Project created successfully.");
      } else {
        toast.error(result.error);
      }
      return result;
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unable to create the project. Please try again.";
      toast.error(message);
      return { success: false, error: message, fieldErrors: {} };
    }
  };
  const [state, formAction, pending] = useActionState(
    runCreateProjectAction,
    initialState,
  );

  const [values, setValues] = useState({
    clientId: clientId || "",
    name: "",
    code: "",
    type: "",
    category: "",
    description: "",
    status: "PLANNING",
    ownerId: "",
    siteInchargeId: "",
    accountManagerId: "",
    budget: "",
    startDate: "",
    endDate: "",
    durationDays: "",
    country: "India",
    state: "Maharashtra",
    city: "Mumbai",
    pinCode: "",
    address: "",
    siteArea: "",
  });

  useEffect(() => {
    if (state.success) {
      const nextPath =
        redirectPath ??
        (clientId
          ? `/dashboard/clients/${clientId}/projects`
          : "/dashboard/projects");
      router.push(nextPath);
    }
  }, [state.success, router, clientId, redirectPath]);

  const fieldError = useMemo(
    () => (field: string) => state?.fieldErrors?.[field]?.[0] ?? "",
    [state],
  );

  const handleChange = (
    e: React.ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >,
  ) => {
    const { name, value } = e.target;
    setValues((v) => ({ ...v, [name]: value }));
  };

  const selectedClientId = values.clientId || clientId;

  // compute durationDays whenever dates change
  useEffect(() => {
    if (values.startDate && values.endDate) {
      const s = new Date(values.startDate);
      const e = new Date(values.endDate);
      const diff = e.getTime() - s.getTime();
      const days = Math.ceil(diff / (1000 * 60 * 60 * 24));
      setValues((v) => ({ ...v, durationDays: String(days >= 0 ? days : 0) }));
    } else {
      setValues((v) => ({ ...v, durationDays: "" }));
    }
  }, [values.startDate, values.endDate]);

  return (
    <form action={formAction}>
      <input type="hidden" name="clientId" value={selectedClientId} />
      <input type="hidden" name="code" value={values.code} />
      <input type="hidden" name="durationDays" value={values.durationDays} />

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link
            href={
              clientId
                ? `/dashboard/clients/${clientId}/projects`
                : "/dashboard/projects"
            }
            className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={pending}
            className="inline-flex items-center justify-center rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300"
          >
            {pending ? "Saving..." : "Create Project"}
          </button>
        </div>
      </div>
      <div className="space-y-6">
        <div className="mt-8 rounded-lg shadow-card border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white">
              1
            </div>
            <h2 className="text-lg font-semibold text-slate-900">
              Project Information
            </h2>
          </div>
          <div className="mt-5 grid gap-4 xl:grid-cols-4">
            {!clientId ? (
              <Select
                label="Client *"
                name="clientId"
                options={[
                  { value: "", label: "Select client" },
                  ...clientOptions.map((client) => ({
                    value: client.id,
                    label: client.name,
                  })),
                ]}
                value={values.clientId}
                onChange={(event) => handleChange(event as any)}
                error={fieldError("clientId")}
              />
            ) : null}

            <Input
              label="Project Name *"
              name="name"
              placeholder="Enter project name"
              value={values.name}
              onChange={(event) => handleChange(event as any)}
              error={fieldError("name")}
            />

            <Input
              label="Project Code"
              name="codeDisplay"
              placeholder={`${clientName ? clientName.slice(0, 3).toUpperCase() + "-001 (generated on save)" : "Auto generated on save"}`}
              value={values.code || ""}
              readOnly
              onChange={() => {}}
            />

            <Select
              label="Project Type"
              name="type"
              options={[
                { value: "", label: "Select project type" },
                { value: "construction", label: "Construction" },
                { value: "consulting", label: "Consulting" },
              ]}
              value={values.type}
              onChange={(event) => handleChange(event as any)}
            />

            <Select
              label="Project Category"
              name="category"
              options={[
                { value: "", label: "Select category" },
                { value: "infra", label: "Infra" },
                { value: "it", label: "IT" },
              ]}
              value={values.category}
              onChange={(event) => handleChange(event as any)}
            />

            <Input
              label="Project Start Date *"
              name="startDate"
              type="date"
              value={values.startDate}
              onChange={(event) => handleChange(event as any)}
            />

            <Input
              label="Estimated End Date *"
              name="endDate"
              type="date"
              value={values.endDate}
              onChange={(event) => handleChange(event as any)}
            />

            <Input
              label="Project Duration (days)"
              name="durationDaysDisplay"
              value={values.durationDays}
              readOnly
            />
          </div>
        </div>
        <div className="rounded-lg shadow-card border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white">
              2
            </div>
            <h2 className="text-lg font-semibold text-slate-900">
              Project Location
            </h2>
          </div>
          <div className="mt-5 grid gap-4 xl:grid-cols-4">
            <Select
              label="Project Country"
              name="country"
              options={[{ value: "India", label: "India" }]}
              value={values.country}
              onChange={(event) => handleChange(event as any)}
            />

            <Select
              label="State"
              name="state"
              options={[{ value: "Maharashtra", label: "Maharashtra" }]}
              value={values.state}
              onChange={(event) => handleChange(event as any)}
            />

            <Input
              label="City"
              name="city"
              value={values.city}
              onChange={(event) => handleChange(event as any)}
            />

            <Input
              label="Pin Code"
              name="pinCode"
              value={values.pinCode}
              onChange={(event) => handleChange(event as any)}
            />

            <div className="col-span-2">
              <Input
                label="Project Address"
                name="address"
                placeholder="Enter full project address"
                value={values.address}
                onChange={(event) => handleChange(event as any)}
              />
            </div>

            <Input
              label="Project Site Area / Landmark"
              name="siteArea"
              placeholder="Enter site area or landmark"
              value={values.siteArea}
              onChange={(event) => handleChange(event as any)}
            />
          </div>
        </div>

        <div className="rounded-lg shadow-card border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white">
              3
            </div>
            <h2 className="text-lg font-semibold text-slate-900">
              Project Leaders
            </h2>
          </div>
          <div className="mt-5 grid gap-4 xl:grid-cols-4">
            <Select
              label="Project Manager"
              name="ownerId"
              options={[
                { value: "", label: "Select project manager" },
                ...users.map((u) => ({ value: u.id, label: u.name })),
              ]}
              value={values.ownerId}
              onChange={(event) => handleChange(event as any)}
            />

            <Select
              label="Site Incharge"
              name="siteInchargeId"
              options={[
                { value: "", label: "Select site incharge" },
                ...users.map((u) => ({ value: u.id, label: u.name })),
              ]}
              value={values.siteInchargeId}
              onChange={(event) => handleChange(event as any)}
            />

            <Select
              label="Account Manager"
              name="accountManagerId"
              options={[
                { value: "", label: "Select account manager" },
                ...users.map((u) => ({ value: u.id, label: u.name })),
              ]}
              value={values.accountManagerId}
              onChange={(event) => handleChange(event as any)}
            />
            <div className="row-span-2 col-span-4">
              <label className="block text-sm font-medium text-slate-700">
                Description
              </label>
              <textarea
                name="description"
                value={values.description}
                onChange={handleChange}
                rows={4}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}
