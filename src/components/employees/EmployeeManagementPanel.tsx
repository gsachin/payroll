"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { RoleBadge } from "@/components/users/RoleBadge";
import {
  createEmployeeAction,
  deleteEmployeeAction,
  updateEmployeeAction,
} from "@/features/employees/actions";
import type {
  EmployeeAuditLogItem,
  EmployeeListItem,
} from "@/features/employees/schemas";
import { useToast } from "@/components/ui/ToastProvider";

const employmentStatusOptions = [
  { value: "ACTIVE", label: "Active" },
  { value: "INACTIVE", label: "Inactive" },
];

const labourRateTypeOptions = [
  { value: "DAILY_WAGE", label: "Daily Wage" },
  { value: "PER_DAY_RATE", label: "Per Day Rate" },
];

type OrganizationOption = { id: string; name: string };

type EmployeeManagementPanelProps = {
  initialEmployees: EmployeeListItem[];
  organizations: OrganizationOption[];
  initialAuditLog: EmployeeAuditLogItem[];
};

type FormValues = {
  id: string;
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
  isAdmin: boolean;
  mobileNumber: string;
  aadhaarNumber: string;
  panNumber: string;
  address: string;
  profilePhotoUrl: string;
  joiningDate: string;
  employmentStatus: string;
  labourRate: string;
  labourRateType: string;
  organizationId: string;
};

type FieldErrors = Partial<Record<keyof FormValues, string>>;

const PAGE_SIZE = 10;

export function EmployeeManagementPanel({
  initialEmployees,
  organizations,
  initialAuditLog,
}: EmployeeManagementPanelProps) {
  const router = useRouter();
  const [employees, setEmployees] = useState(initialEmployees);
  const [auditLog, setAuditLog] = useState(initialAuditLog);
  const [search, setSearch] = useState("");
  const [organizationFilter, setOrganizationFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [mode, setMode] = useState<"create" | "edit">("create");
  const [selectedEmployee, setSelectedEmployee] =
    useState<EmployeeListItem | null>(null);
  const [formValues, setFormValues] = useState<FormValues>({
    id: "",
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
    isAdmin: false,
    mobileNumber: "",
    aadhaarNumber: "",
    panNumber: "",
    address: "",
    profilePhotoUrl: "",
    joiningDate: new Date().toISOString().split("T")[0],
    employmentStatus: "ACTIVE",
    labourRate: "0",
    labourRateType: "DAILY_WAGE",
    organizationId: "",
  });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const toast = useToast();
  const [isPending, startTransition] = useTransition();

  const filteredEmployees = useMemo(() => {
    return employees.filter((employee) => {
      const matchesSearch =
        !search ||
        [
          employee.name,
          employee.email,
          employee.mobileNumber,
          employee.aadhaarNumber,
          employee.panNumber,
        ].some((value) => (value ?? "").toLowerCase().includes(search.toLowerCase()));

      const matchesOrg =
        !organizationFilter || employee.organizationId === organizationFilter;
      const matchesStatus =
        !statusFilter || employee.employmentStatus === statusFilter;

      return matchesSearch && matchesOrg && matchesStatus;
    });
  }, [employees, search, organizationFilter, statusFilter]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredEmployees.length / PAGE_SIZE),
  );
  const paginatedEmployees = filteredEmployees.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE,
  );

  const goToAddEmployee = () => {
    router.push("/dashboard/super-admin/employees/add");
  };

  const openEditModal = (employee: EmployeeListItem) => {
    setMode("edit");
    setSelectedEmployee(employee);
    setFormValues({
      id: employee.id,
      name: employee.name,
      email: employee.email,
      password: "",
      confirmPassword: "",
      isAdmin: employee.role === "ADMIN",
      mobileNumber: employee.mobileNumber ?? "",
      aadhaarNumber: employee.aadhaarNumber ?? "",
      panNumber: employee.panNumber ?? "",
      address: employee.address ?? "",
      profilePhotoUrl: employee.profilePhotoUrl ?? "",
      joiningDate: (employee.joiningDate ?? "").split("T")[0],
      employmentStatus: employee.employmentStatus ?? "ACTIVE",
      labourRate: (employee.labourRate ?? 0).toString(),
      labourRateType: employee.labourRateType ?? "DAILY_WAGE",
      organizationId: employee.organizationId ?? "",
    });
    setFieldErrors({});
    setIsModalOpen(true);
  };

  const closeModal = () => setIsModalOpen(false);

  const handleChange = (field: keyof FormValues, value: string | boolean) => {
    let next: string | boolean = value;
    if (field === "panNumber" && typeof value === "string") {
      next = value.toUpperCase().replace(/\s+/g, "");
    }
    setFormValues((current) => ({ ...current, [field]: next }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFieldErrors({});

    startTransition(async () => {
      try {
        const payload = {
          ...formValues,
          role: formValues.isAdmin ? "ADMIN" : "EMPLOYEE",
          organizationId: formValues.organizationId || undefined,
        };

        if (mode === "create") {
          const result = await createEmployeeAction(payload);
          if (!result.success) {
            if (result.fieldErrors) {
              const fe = result.fieldErrors as Record<string, string[]>;
              setFieldErrors(fe as FieldErrors);
              const msg = Object.values(fe).flat().join(" • ");
              toast.error(msg || result.error || "Unable to create employee.");
            } else {
              toast.error(result.error || "Unable to create employee.");
            }
            return;
          }
          setEmployees((current) => [result.data!, ...current]);
          setAuditLog((current) => [
            {
              id: `${Date.now()}-created`,
              action: "CREATED",
              employeeName: result.data!.name,
              actorName: "You",
              organizationName: result.data!.organizationName,
              details: "Employee record created",
              createdAt: new Date().toISOString(),
            },
            ...current,
          ]);
          toast.success("Employee created successfully.");
          closeModal();
          return;
        }

        const result = await updateEmployeeAction(payload);
        if (!result.success) {
          if (result.fieldErrors) {
            const fe = result.fieldErrors as Record<string, string[]>;
            setFieldErrors(fe as FieldErrors);
            const msg = Object.values(fe).flat().join(" • ");
            toast.error(msg || result.error || "Unable to update employee.");
          } else {
            toast.error(result.error || "Unable to update employee.");
          }
          return;
        }
        setEmployees((current) =>
          current.map((employee) =>
            employee.id === result.data!.id ? result.data! : employee,
          ),
        );
        setAuditLog((current) => [
          {
            id: `${Date.now()}-updated`,
            action: "UPDATED",
            employeeName: result.data!.name,
            actorName: "You",
            organizationName: result.data!.organizationName,
            details: "Employee details updated",
            createdAt: new Date().toISOString(),
          },
          ...current,
        ]);
        toast.success("Employee updated successfully.");
        closeModal();
      } catch (error) {
        toast.error("Unable to save changes. Please try again.");
      }
    });
  };

  const handleDelete = async (employeeId: string) => {
    if (
      !window.confirm(
        "Are you sure you want to permanently delete this employee?",
      )
    ) {
      return;
    }

    startTransition(async () => {
      try {
        const result = await deleteEmployeeAction({ id: employeeId });
        if (!result.success) {
          toast.error(result.error || "Unable to delete employee.");
          return;
        }
        setEmployees((current) =>
          current.filter((employee) => employee.id !== employeeId),
        );
        toast.success("Employee removed successfully.");
      } catch (error) {
        toast.error("Unable to delete employee. Please try again.");
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              type="search"
              placeholder="Search employees"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="sm:min-w-[280px]"
            />
            <Select
              label="Organization"
              name="organizationFilter"
              value={organizationFilter}
              onChange={(event) => {
                setOrganizationFilter(event.target.value);
                setPage(1);
              }}
              options={[
                { value: "", label: "All organizations" },
                ...organizations.map((org) => ({
                  value: org.id,
                  label: org.name,
                })),
              ]}
            />
            <Select
              label="Status"
              name="statusFilter"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value);
                setPage(1);
              }}
              options={[
                { value: "", label: "All statuses" },
                ...employmentStatusOptions,
              ]}
            />
          </div>
          <Button onClick={goToAddEmployee}>Add employee</Button>
        </div>
      </div>

      {/* status messages are shown via toast */}

      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Name</th>
                <th className="px-4 py-3 text-left font-semibold">
                  Organization
                </th>
                <th className="px-4 py-3 text-left font-semibold">Role</th>
                <th className="px-4 py-3 text-left font-semibold">Status</th>
                <th className="px-4 py-3 text-left font-semibold">
                  Labour rate
                </th>
                <th className="px-4 py-3 text-left font-semibold">Joined</th>
                <th className="px-4 py-3 text-left font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {paginatedEmployees.map((employee) => (
                <tr key={employee.id} className="hover:bg-slate-50">
                  <td className="px-4 py-4">
                    <div className="font-medium text-slate-900">
                      {employee.name}
                    </div>
                    <div className="text-xs text-slate-500">
                      {employee.email}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      {employee.mobileNumber}
                    </div>
                  </td>
                  <td className="px-4 py-4 text-slate-700">
                    {employee.organizationName ?? "Unassigned"}
                  </td>
                  <td className="px-4 py-4 text-slate-700">
                    <RoleBadge role={employee.role} />
                  </td>
                  <td className="px-4 py-4 text-slate-700">
                    {employee.employmentStatus}
                  </td>
                  <td className="px-4 py-4 text-slate-700">
                    ₹{(employee.labourRate ?? 0).toFixed(2)} /{" "}
                    {employee.labourRateType === "DAILY_WAGE"
                      ? "Day"
                      : "Per day"}
                  </td>
                  <td className="px-4 py-4 text-slate-700">
                    {employee.joiningDate
                      ? new Date(employee.joiningDate).toLocaleDateString()
                      : "-"}
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => openEditModal(employee)}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => handleDelete(employee.id)}
                      >
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {paginatedEmployees.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-8 text-center text-sm text-slate-500"
                  >
                    No employees match your filters.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-200 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-500">
            Showing {paginatedEmployees.length} of {filteredEmployees.length}{" "}
            employees.
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Previous
            </Button>
            <span className="text-sm text-slate-600">
              Page {page} of {totalPages}
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={page >= totalPages}
              onClick={() =>
                setPage((current) => Math.min(totalPages, current + 1))
              }
            >
              Next
            </Button>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">
            Employee audit log
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Track recent employee creation, assignment, transfer, and update
            events.
          </p>

          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">When</th>
                  <th className="px-4 py-3 text-left font-semibold">Action</th>
                  <th className="px-4 py-3 text-left font-semibold">
                    Employee
                  </th>
                  <th className="px-4 py-3 text-left font-semibold">
                    Performed by
                  </th>
                  <th className="px-4 py-3 text-left font-semibold">
                    Organization
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {auditLog.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 text-slate-700">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{log.action}</td>
                    <td className="px-4 py-3 text-slate-700">
                      {log.employeeName}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {log.actorName}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {log.organizationName ?? "–"}
                    </td>
                  </tr>
                ))}
                {auditLog.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-sm text-slate-500"
                    >
                      No audit history available.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <Modal
        open={isModalOpen}
        onClose={closeModal}
        title={mode === "create" ? "Add new employee" : "Edit employee details"}
        description="Manage central employee profile information, organization assignment, and labour rate."
        size="lg"
      >
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="grid gap-4 lg:grid-cols-2">
            <Input
              label="Full name"
              name="name"
              value={formValues.name}
              onChange={(event) => handleChange("name", event.target.value)}
              error={fieldErrors.name}
            />
            <Input
              label="Email address"
              name="email"
              type="email"
              value={formValues.email}
              onChange={(event) => handleChange("email", event.target.value)}
              error={fieldErrors.email}
            />
            <Input
              label="Mobile number"
              name="mobileNumber"
              type="tel"
              value={formValues.mobileNumber}
              onChange={(event) =>
                handleChange("mobileNumber", event.target.value)
              }
              error={fieldErrors.mobileNumber}
            />
            <Input
              label="Aadhaar number"
              name="aadhaarNumber"
              value={formValues.aadhaarNumber}
              onChange={(event) =>
                handleChange("aadhaarNumber", event.target.value)
              }
              error={fieldErrors.aadhaarNumber}
            />
            <Input
              label="PAN number"
              name="panNumber"
              value={formValues.panNumber}
              onChange={(event) =>
                handleChange("panNumber", event.target.value)
              }
              error={fieldErrors.panNumber}
            />
            <Input
              label="Profile photo URL"
              name="profilePhotoUrl"
              value={formValues.profilePhotoUrl}
              onChange={(event) =>
                handleChange("profilePhotoUrl", event.target.value)
              }
              error={fieldErrors.profilePhotoUrl}
            />
            <Input
              label="Joining date"
              name="joiningDate"
              type="date"
              value={formValues.joiningDate}
              onChange={(event) =>
                handleChange("joiningDate", event.target.value)
              }
              error={fieldErrors.joiningDate}
            />
            <Select
              label="Employment status"
              name="employmentStatus"
              value={formValues.employmentStatus}
              onChange={(event) =>
                handleChange("employmentStatus", event.target.value)
              }
              options={employmentStatusOptions}
            />
            <Input
              label="Labour rate"
              name="labourRate"
              type="number"
              min="0"
              step="0.01"
              value={formValues.labourRate}
              onChange={(event) =>
                handleChange("labourRate", event.target.value)
              }
              error={fieldErrors.labourRate}
            />
            <Select
              label="Rate type"
              name="labourRateType"
              value={formValues.labourRateType}
              onChange={(event) =>
                handleChange("labourRateType", event.target.value)
              }
              options={labourRateTypeOptions}
            />
            <Select
              label="Assigned organization"
              name="organizationId"
              value={formValues.organizationId}
              onChange={(event) =>
                handleChange("organizationId", event.target.value)
              }
              options={[
                { value: "", label: "Unassigned" },
                ...organizations.map((org) => ({
                  value: org.id,
                  label: org.name,
                })),
              ]}
            />
            <Input
              label="Address"
              name="address"
              value={formValues.address}
              onChange={(event) => handleChange("address", event.target.value)}
              error={fieldErrors.address}
            />
            {mode === "create" ? (
              <div className="rounded-3xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      Admin access
                    </p>
                    <p className="mt-1 text-sm text-slate-600">
                      Grant admin permissions and create login credentials only
                      when this employee requires admin access.
                    </p>
                  </div>
                  <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={formValues.isAdmin}
                      onChange={(event) =>
                        handleChange("isAdmin", event.target.checked)
                      }
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Admin
                  </label>
                </div>
                <div className="mt-4 space-y-3">
                  <Input
                    label="Password"
                    name="password"
                    type="password"
                    placeholder={
                      formValues.isAdmin
                        ? "Create admin password"
                        : "Optional password for employee login"
                    }
                    value={formValues.password}
                    onChange={(event) =>
                      handleChange("password", event.target.value)
                    }
                    error={fieldErrors.password}
                  />
                  <Input
                    label="Confirm password"
                    name="confirmPassword"
                    type="password"
                    placeholder={
                      formValues.isAdmin
                        ? "Confirm admin password"
                        : "Confirm password if set"
                    }
                    value={formValues.confirmPassword}
                    onChange={(event) =>
                      handleChange("confirmPassword", event.target.value)
                    }
                    error={fieldErrors.confirmPassword}
                  />
                </div>
              </div>
            ) : (
              <Input
                label="Password"
                name="password"
                type="password"
                placeholder="Leave blank to keep current password"
                value={formValues.password}
                onChange={(event) =>
                  handleChange("password", event.target.value)
                }
                error={fieldErrors.password}
              />
            )}
          </div>

          <div className="flex justify-end gap-3 pt-4">
            <Button variant="secondary" onClick={closeModal} type="button">
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {mode === "create" ? "Create employee" : "Save changes"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
