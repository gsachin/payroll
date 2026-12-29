"use client";

import { useActionState } from "react";

import {
  createClientAction,
  createJobRoleAction,
  createPlacementAction,
  createProjectAction,
  updateClientAction,
  updateJobRoleAction,
  updatePlacementAction,
  updateProjectAction,
} from "@/app/actions/setup";
import { IDLE_FORM_STATE, type FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/web/SubmitButton";
import { FormMessage } from "@/components/web/states";
import { paiseToRupeesInput } from "@/server/domain/policy/rules";

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200";
const labelClass = "mb-1 block text-sm font-medium text-slate-700";

export type ClientFormValue = {
  id: string;
  name: string;
  addressLine: string;
  city: string;
  state: string;
  stateCode: string;
  pinCode: string;
  country: string;
  gstin?: string;
  contactName?: string;
  contactMobile?: string;
  status: "ACTIVE" | "ARCHIVED";
  version: number;
};

function ClientFields({ client }: { client?: ClientFormValue }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div>
        <label htmlFor="clientName" className={labelClass}>
          Client name
        </label>
        <input
          id="clientName"
          name="name"
          required
          defaultValue={client?.name}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="clientStatus" className={labelClass}>
          Status
        </label>
        <select
          id="clientStatus"
          name="status"
          defaultValue={client?.status ?? "ACTIVE"}
          className={inputClass}
        >
          <option value="ACTIVE">ACTIVE</option>
          <option value="ARCHIVED">ARCHIVED</option>
        </select>
      </div>
      <div className="md:col-span-2">
        <label htmlFor="clientAddressLine" className={labelClass}>
          Address
        </label>
        <input
          id="clientAddressLine"
          name="addressLine"
          required
          defaultValue={client?.addressLine}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="clientCity" className={labelClass}>
          City
        </label>
        <input
          id="clientCity"
          name="city"
          required
          defaultValue={client?.city}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="clientState" className={labelClass}>
          State
        </label>
        <input
          id="clientState"
          name="state"
          required
          defaultValue={client?.state}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="clientStateCode" className={labelClass}>
          State code
        </label>
        <input
          id="clientStateCode"
          name="stateCode"
          required
          defaultValue={client?.stateCode}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="clientPinCode" className={labelClass}>
          PIN code
        </label>
        <input
          id="clientPinCode"
          name="pinCode"
          required
          defaultValue={client?.pinCode}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="clientCountry" className={labelClass}>
          Country
        </label>
        <input
          id="clientCountry"
          name="country"
          required
          defaultValue={client?.country ?? "IN"}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="clientGstin" className={labelClass}>
          GSTIN
        </label>
        <input
          id="clientGstin"
          name="gstin"
          defaultValue={client?.gstin ?? ""}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="clientContactName" className={labelClass}>
          Contact name
        </label>
        <input
          id="clientContactName"
          name="contactName"
          defaultValue={client?.contactName ?? ""}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="clientContactMobile" className={labelClass}>
          Contact mobile
        </label>
        <input
          id="clientContactMobile"
          name="contactMobile"
          defaultValue={client?.contactMobile ?? ""}
          className={inputClass}
        />
      </div>
    </div>
  );
}

export function CreateClientForm() {
  const [state, formAction] = useActionState<FormState, FormData>(
    createClientAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Client created." />
      <ClientFields />
      <SubmitButton pendingLabel="Creating...">Create client</SubmitButton>
    </form>
  );
}

export function UpdateClientForm({ client }: { client: ClientFormValue }) {
  const [state, formAction] = useActionState<FormState, FormData>(
    updateClientAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Client updated." />
      <input type="hidden" name="id" value={client.id} />
      <input type="hidden" name="version" value={client.version} />
      <ClientFields client={client} />
      <SubmitButton pendingLabel="Updating...">Update client</SubmitButton>
    </form>
  );
}

export type ProjectFormValue = {
  id: string;
  kind: "CLIENT" | "INTERNAL";
  clientId?: string;
  name: string;
  status: string;
  startDate: string;
  endDate?: string;
  siteAddress?: string;
  siteCity?: string;
  siteState?: string;
  siteStateCode?: string;
  sitePinCode?: string;
  version: number;
};

export type Option = { id: string; label: string };

function ProjectFields({
  project,
  clients,
}: {
  project?: ProjectFormValue;
  clients: Option[];
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div>
        <label htmlFor="projectName" className={labelClass}>
          Project name
        </label>
        <input
          id="projectName"
          name="name"
          required
          defaultValue={project?.name}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="projectKind" className={labelClass}>
          Project type
        </label>
        <select
          id="projectKind"
          name="kind"
          defaultValue={project?.kind ?? "INTERNAL"}
          className={inputClass}
        >
          <option value="INTERNAL">INTERNAL</option>
          <option value="CLIENT">CLIENT</option>
        </select>
      </div>
      <div>
        <label htmlFor="projectClientId" className={labelClass}>
          Client (required for CLIENT projects)
        </label>
        <select
          id="projectClientId"
          name="clientId"
          defaultValue={project?.clientId ?? ""}
          className={inputClass}
        >
          <option value="">None (internal)</option>
          {clients.map((client) => (
            <option key={client.id} value={client.id}>
              {client.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="projectStatus" className={labelClass}>
          Status
        </label>
        <select
          id="projectStatus"
          name="status"
          defaultValue={project?.status ?? "ACTIVE"}
          className={inputClass}
        >
          {["PLANNING", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"].map(
            (status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ),
          )}
        </select>
      </div>
      <div>
        <label htmlFor="projectStartDate" className={labelClass}>
          Start date
        </label>
        <input
          id="projectStartDate"
          name="startDate"
          type="date"
          required
          defaultValue={project?.startDate}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="projectEndDate" className={labelClass}>
          End date
        </label>
        <input
          id="projectEndDate"
          name="endDate"
          type="date"
          defaultValue={project?.endDate ?? ""}
          className={inputClass}
        />
      </div>
      <div className="md:col-span-2">
        <label htmlFor="siteAddress" className={labelClass}>
          Site address
        </label>
        <input
          id="siteAddress"
          name="siteAddress"
          defaultValue={project?.siteAddress ?? ""}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="siteCity" className={labelClass}>
          Site city
        </label>
        <input
          id="siteCity"
          name="siteCity"
          defaultValue={project?.siteCity ?? ""}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="siteState" className={labelClass}>
          Site state
        </label>
        <input
          id="siteState"
          name="siteState"
          defaultValue={project?.siteState ?? ""}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="siteStateCode" className={labelClass}>
          Site state code
        </label>
        <input
          id="siteStateCode"
          name="siteStateCode"
          defaultValue={project?.siteStateCode ?? ""}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="sitePinCode" className={labelClass}>
          Site PIN code
        </label>
        <input
          id="sitePinCode"
          name="sitePinCode"
          defaultValue={project?.sitePinCode ?? ""}
          className={inputClass}
        />
      </div>
    </div>
  );
}

export function CreateProjectForm({ clients }: { clients: Option[] }) {
  const [state, formAction] = useActionState<FormState, FormData>(
    createProjectAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Project created." />
      <ProjectFields clients={clients} />
      <SubmitButton pendingLabel="Creating...">Create project</SubmitButton>
    </form>
  );
}

export function UpdateProjectForm({
  project,
  clients,
}: {
  project: ProjectFormValue;
  clients: Option[];
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    updateProjectAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Project updated." />
      <input type="hidden" name="id" value={project.id} />
      <input type="hidden" name="version" value={project.version} />
      <ProjectFields project={project} clients={clients} />
      <SubmitButton pendingLabel="Updating...">Update project</SubmitButton>
    </form>
  );
}

export type JobRoleFormValue = {
  id: string;
  code: string;
  name: string;
  billRatePaise: number;
  costRatePaise: number;
  nightAllowancePaise: number;
  otherAllowancePaise: number;
  active: boolean;
  version: number;
};

function JobRoleFields({ role }: { role?: JobRoleFormValue }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div>
        <label htmlFor="roleCode" className={labelClass}>
          Code
        </label>
        <input
          id="roleCode"
          name="code"
          required
          defaultValue={role?.code}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="roleName" className={labelClass}>
          Name
        </label>
        <input
          id="roleName"
          name="name"
          required
          defaultValue={role?.name}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="billRateRupees" className={labelClass}>
          Bill rate (INR)
        </label>
        <input
          id="billRateRupees"
          name="billRateRupees"
          inputMode="decimal"
          required
          defaultValue={role ? paiseToRupeesInput(role.billRatePaise) : ""}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="costRateRupees" className={labelClass}>
          Cost rate (INR)
        </label>
        <input
          id="costRateRupees"
          name="costRateRupees"
          inputMode="decimal"
          required
          defaultValue={role ? paiseToRupeesInput(role.costRatePaise) : ""}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="nightAllowanceRupees" className={labelClass}>
          Night allowance (INR)
        </label>
        <input
          id="nightAllowanceRupees"
          name="nightAllowanceRupees"
          inputMode="decimal"
          required
          defaultValue={
            role ? paiseToRupeesInput(role.nightAllowancePaise) : ""
          }
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="otherAllowanceRupees" className={labelClass}>
          Other allowance (INR)
        </label>
        <input
          id="otherAllowanceRupees"
          name="otherAllowanceRupees"
          inputMode="decimal"
          required
          defaultValue={
            role ? paiseToRupeesInput(role.otherAllowancePaise) : ""
          }
          className={inputClass}
        />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="active"
          defaultChecked={role ? role.active : true}
        />
        Active
      </label>
    </div>
  );
}

export function CreateJobRoleForm() {
  const [state, formAction] = useActionState<FormState, FormData>(
    createJobRoleAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Job role created." />
      <JobRoleFields />
      <SubmitButton pendingLabel="Creating...">Create job role</SubmitButton>
    </form>
  );
}

export function UpdateJobRoleForm({ role }: { role: JobRoleFormValue }) {
  const [state, formAction] = useActionState<FormState, FormData>(
    updateJobRoleAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Job role updated." />
      <input type="hidden" name="id" value={role.id} />
      <input type="hidden" name="version" value={role.version} />
      <JobRoleFields role={role} />
      <SubmitButton pendingLabel="Updating...">Update job role</SubmitButton>
    </form>
  );
}

export type PlacementFormValue = {
  id: string;
  employeeId: string;
  projectId: string;
  jobRoleId: string;
  supervisorId?: string;
  startDate: string;
  endDate?: string;
  endReason?: string;
  billRatePaise?: number;
  costRatePaise?: number;
  nightAllowancePaise?: number;
  otherAllowancePaise?: number;
  defaultNightShift: boolean;
  weeklyOffDays: number[];
  version: number;
};

const WEEKDAYS = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 7, label: "Sun" },
] as const;

function PlacementFields({
  placement,
  employees,
  projects,
  jobRoles,
}: {
  placement?: PlacementFormValue;
  employees: Option[];
  projects: Option[];
  jobRoles: Option[];
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div>
        <label htmlFor="placementEmployee" className={labelClass}>
          Employee
        </label>
        <select
          id="placementEmployee"
          name="employeeId"
          required
          defaultValue={placement?.employeeId ?? ""}
          className={inputClass}
        >
          <option value="">Select employee</option>
          {employees.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="placementProject" className={labelClass}>
          Project
        </label>
        <select
          id="placementProject"
          name="projectId"
          required
          defaultValue={placement?.projectId ?? ""}
          className={inputClass}
        >
          <option value="">Select project</option>
          {projects.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="placementJobRole" className={labelClass}>
          Job role
        </label>
        <select
          id="placementJobRole"
          name="jobRoleId"
          required
          defaultValue={placement?.jobRoleId ?? ""}
          className={inputClass}
        >
          <option value="">Select job role</option>
          {jobRoles.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="placementSupervisor" className={labelClass}>
          Supervisor ID (optional)
        </label>
        <input
          id="placementSupervisor"
          name="supervisorId"
          defaultValue={placement?.supervisorId ?? ""}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="placementStartDate" className={labelClass}>
          Start date
        </label>
        <input
          id="placementStartDate"
          name="startDate"
          type="date"
          required
          defaultValue={placement?.startDate}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="placementEndDate" className={labelClass}>
          End date
        </label>
        <input
          id="placementEndDate"
          name="endDate"
          type="date"
          defaultValue={placement?.endDate ?? ""}
          className={inputClass}
        />
      </div>
      <div className="md:col-span-2">
        <label htmlFor="placementEndReason" className={labelClass}>
          End reason
        </label>
        <input
          id="placementEndReason"
          name="endReason"
          defaultValue={placement?.endReason ?? ""}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="placementBillRate" className={labelClass}>
          Bill rate override (INR)
        </label>
        <input
          id="placementBillRate"
          name="billRateRupees"
          inputMode="decimal"
          defaultValue={
            placement?.billRatePaise !== undefined
              ? paiseToRupeesInput(placement.billRatePaise)
              : ""
          }
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="placementCostRate" className={labelClass}>
          Cost rate override (INR)
        </label>
        <input
          id="placementCostRate"
          name="costRateRupees"
          inputMode="decimal"
          defaultValue={
            placement?.costRatePaise !== undefined
              ? paiseToRupeesInput(placement.costRatePaise)
              : ""
          }
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="placementNight" className={labelClass}>
          Night allowance override (INR)
        </label>
        <input
          id="placementNight"
          name="nightAllowanceRupees"
          inputMode="decimal"
          defaultValue={
            placement?.nightAllowancePaise !== undefined
              ? paiseToRupeesInput(placement.nightAllowancePaise)
              : ""
          }
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="placementOther" className={labelClass}>
          Other allowance override (INR)
        </label>
        <input
          id="placementOther"
          name="otherAllowanceRupees"
          inputMode="decimal"
          defaultValue={
            placement?.otherAllowancePaise !== undefined
              ? paiseToRupeesInput(placement.otherAllowancePaise)
              : ""
          }
          className={inputClass}
        />
      </div>
      <fieldset className="md:col-span-2">
        <legend className={labelClass}>Weekly off days</legend>
        <div className="flex flex-wrap gap-4">
          {WEEKDAYS.map((day) => (
            <label key={day.value} className="flex items-center gap-1 text-sm">
              <input
                type="checkbox"
                name="weeklyOffDays"
                value={day.value}
                defaultChecked={placement?.weeklyOffDays.includes(day.value)}
              />
              {day.label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="defaultNightShift"
          defaultChecked={placement?.defaultNightShift ?? false}
        />
        Default night shift
      </label>
    </div>
  );
}

export function CreatePlacementForm({
  employees,
  projects,
  jobRoles,
}: {
  employees: Option[];
  projects: Option[];
  jobRoles: Option[];
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    createPlacementAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Placement created." />
      <PlacementFields
        employees={employees}
        projects={projects}
        jobRoles={jobRoles}
      />
      <SubmitButton pendingLabel="Creating...">Assign placement</SubmitButton>
    </form>
  );
}

export function UpdatePlacementForm({
  placement,
  employees,
  projects,
  jobRoles,
}: {
  placement: PlacementFormValue;
  employees: Option[];
  projects: Option[];
  jobRoles: Option[];
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    updatePlacementAction,
    IDLE_FORM_STATE,
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} successMessage="Placement updated." />
      <input type="hidden" name="id" value={placement.id} />
      <input type="hidden" name="version" value={placement.version} />
      <PlacementFields
        placement={placement}
        employees={employees}
        projects={projects}
        jobRoles={jobRoles}
      />
      <SubmitButton pendingLabel="Updating...">Update placement</SubmitButton>
    </form>
  );
}
