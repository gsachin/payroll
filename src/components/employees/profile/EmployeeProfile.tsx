"use client";

import { useState } from "react";
import Link from "next/link";
import Tabs from "@/components/common/Tabs";
import AttendanceTab from "./AttendanceTab";
import CurrentAssignmentTab from "./CurrentAssignmentTab";
import DocumentsTab from "./DocumentsTab";
import EmploymentTab from "./EmploymentTab";
import ExpensesTab from "./ExpensesTab";
import NotesTab from "./NotesTab";
import OverviewTab from "./OverviewTab";
import PayrollTab from "./PayrollTab";
import PersonalDetailsTab from "./PersonalDetailsTab";
import type { EmployeeFnfData, EmployeeProfileData, EmployeeProfileRecord } from "./profile-types";
import FnfTab from "./FnfTab";

const tabs = [
  { id: "overview", label: "Overview" },
  { id: "personal", label: "Personal Details" },
  { id: "employment", label: "Employment" },
  { id: "assignment", label: "Current Assignment" },
  { id: "attendance", label: "Attendance" },
  { id: "payroll", label: "Payroll" },
  { id: "expenses", label: "Expenses" },
  { id: "documents", label: "Documents" },
  { id: "notes", label: "Notes" },
  { id: "fnf", label: "Full & Final Settlement" },
];

export function EmployeeProfile({
  employee,
  profileData,
  fnfData,
}: {
  employee: EmployeeProfileRecord;
  profileData: EmployeeProfileData;
  fnfData: EmployeeFnfData | null;
}) {
  const [activeTab, setActiveTab] = useState("overview");
  const isActive = employee.employmentStatus?.toUpperCase() === "ACTIVE" || employee.status?.toUpperCase() === "ACTIVE";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs font-medium text-slate-500">
          <Link href="/dashboard" className="hover:text-slate-800">Dashboard</Link>
          <span className="px-2">/</span>
          <Link href="/dashboard/super-admin" className="hover:text-slate-800">Workforce</Link>
          <span className="px-2">/</span>
          <Link href="/dashboard/super-admin/employees" className="hover:text-slate-800">Employees</Link>
          <span className="px-2">/</span>
          <span className="text-slate-800">Employee Profile</span>
        </p>
        <div className="flex items-center gap-2">
          <Link href="/dashboard/super-admin/employees" className="rounded-md border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            ← Back to Employees
          </Link>
          <Link href={`/dashboard/super-admin/employees/add?editId=${encodeURIComponent(employee.id)}`} className="rounded-md border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            Edit Employee
          </Link>
          <details className="group relative">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700">
              More Actions <span aria-hidden="true">⌄</span>
            </summary>
            <div className="absolute right-0 z-20 mt-1 min-w-36 rounded-md border border-slate-200 bg-white p-1 shadow-lg">
              <button type="button" onClick={() => window.print()} className="w-full rounded px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50">
                Print Profile
              </button>
            </div>
          </details>
        </div>
      </div>

      <section className="grid gap-4 rounded-md border border-slate-200 bg-white p-4 md:grid-cols-[minmax(280px,1.35fr)_repeat(3,minmax(135px,1fr))] md:items-center">
        <div className="flex min-w-0 items-center gap-4">
          {employee.profilePhotoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={employee.profilePhotoUrl} alt="" className="size-20 shrink-0 rounded-full border border-slate-200 object-cover" />
          ) : (
            <span className="grid size-20 shrink-0 place-items-center rounded-full bg-slate-100 text-2xl font-semibold text-slate-500">{employee.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold text-slate-900">{employee.name}</h1>
            <p className="mt-1 text-xs text-slate-500">{employee.employeeCode || "No employee code"}</p>
            <p className="mt-1 text-xs text-slate-600">{employee.designation || employee.roleCategory || employee.skillTrade || "Employee"}</p>
            <p className="mt-1 truncate text-xs text-slate-600">{employee.mobileNumber || "—"} · {employee.email}</p>
            <span className={`mt-2 inline-flex rounded-full px-2 py-1 text-[11px] font-semibold ${isActive ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{isActive ? "Active" : employee.employmentStatus || employee.status || "Unknown"}</span>
          </div>
        </div>
        <div className="border-l border-slate-100 pl-4">
          <p className="text-[11px] text-slate-500">Date of Joining</p>
          <p className="mt-1 text-sm font-semibold text-slate-900">{employee.joiningDate ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(employee.joiningDate)) : "—"}</p>
        </div>
        <div className="border-l border-slate-100 pl-4">
          <p className="text-[11px] text-slate-500">Employee Code</p>
          <p className="mt-1 text-sm font-semibold text-slate-900">{employee.employeeCode || "—"}</p>
        </div>
        <div className="border-l border-slate-100 pl-4">
          <p className="text-[11px] text-slate-500">Aadhaar Number</p>
          <p className="mt-1 text-sm font-semibold text-slate-900">{employee.aadhaarNumber || "—"}</p>
        </div>
      </section>

      <Tabs
        tabs={tabs}
        activeTab={activeTab}
        onChange={setActiveTab}
        className="employee-profile-tabs"
      />
      <div className="pt-1">
        {activeTab === "overview" && <OverviewTab employee={employee} profileData={profileData} />}
        {activeTab === "personal" && <PersonalDetailsTab employee={employee} />}
        {activeTab === "employment" && <EmploymentTab employee={employee} />}
        {activeTab === "assignment" && <CurrentAssignmentTab employee={employee} profileData={profileData} />}
        {activeTab === "attendance" && <AttendanceTab profileData={profileData} />}
        {activeTab === "payroll" && <PayrollTab employee={employee} profileData={profileData} />}
        {activeTab === "expenses" && <ExpensesTab profileData={profileData} />}
        {activeTab === "documents" && <DocumentsTab employee={employee} />}
        {activeTab === "notes" && <NotesTab />}
        {activeTab === "fnf" && (
          <FnfTab
            employeeId={employee.id}
            employeeName={employee.name}
            employeeCode={employee.employeeCode}
            lastWorkingDate={employee.lastWorkingDate}
            isInactive={!isActive}
            fnfData={fnfData}
          />
        )}
      </div>
    </div>
  );
}