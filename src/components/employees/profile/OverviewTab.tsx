import { ProfileField, ProfileSection, formatProfileAmount, formatProfileDate } from "./ProfileField";
import type { EmployeeProfileData, EmployeeProfileRecord } from "./profile-types";

export default function OverviewTab({
  employee,
  profileData,
}: {
  employee: EmployeeProfileRecord;
  profileData: EmployeeProfileData;
}) {
  const presentDays = profileData.attendance.filter((item) => item.status === "PRESENT").length;
  const absentDays = profileData.attendance.filter((item) => item.status === "ABSENT").length;
  const leaveDays = profileData.attendance.filter((item) => item.status === "LEAVE").length;
  const earnings = profileData.attendance.reduce((total, item) => {
    if (item.status === "PRESENT") return total + (item.costRate ?? employee.dailyWage ?? employee.labourRate ?? 0);
    if (item.status === "HALF_DAY") return total + (item.costRate ?? employee.dailyWage ?? employee.labourRate ?? 0) / 2;
    return total;
  }, 0);
  const currentAssignment = profileData.assignments.find((assignment) => assignment.status === "ACTIVE");

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <ProfileSection title="Personal Information">
          <ProfileField label="Father's Name" value={employee.fatherOrHusbandName} />
          <ProfileField label="Date of Birth" value={formatProfileDate(employee.dateOfBirth)} />
          <ProfileField label="Gender" value={employee.gender} />
          <ProfileField label="Marital Status" value={employee.maritalStatus} />
          <ProfileField label="Blood Group" value={employee.bloodGroup} />
          <ProfileField label="Nationality" value={employee.nationality} />
          <ProfileField label="Languages Known" value="—" />
        </ProfileSection>
        <ProfileSection title="Employment Information">
          <ProfileField label="Designation" value={employee.designation} />
          <ProfileField label="Role / Category" value={employee.roleCategory || employee.skillTrade} />
          <ProfileField label="Employment Type" value={employee.employmentType} />
          <ProfileField label="Salary Type" value={employee.salaryType} />
          <ProfileField label="Daily Wage" value={formatProfileAmount(currentAssignment?.roleCostRate ?? employee.dailyWage ?? employee.labourRate)} />
          <ProfileField label="Overtime Rate" value={formatProfileAmount(employee.overtimeRate)} />
          <ProfileField label="Work Location" value={employee.workLocation} />
          <ProfileField label="Reporting To" value={employee.supervisor} />
        </ProfileSection>
        <div className="space-y-4">
          <ProfileSection title="Current Assignment">
            <ProfileField label="Client" value={currentAssignment?.clientName ?? employee.organization?.name} />
            <ProfileField label="Project / Site" value={currentAssignment?.projectName ?? employee.workLocation} />
            <ProfileField label="Supervisor" value={currentAssignment?.supervisorName ?? employee.supervisor} />
            <ProfileField label="Role on Site" value={currentAssignment?.jobRoleName ?? employee.designation} />
            <ProfileField label="Date of Assignment" value={formatProfileDate(currentAssignment?.startDate)} />
            <ProfileField label="Billing Rate" value={formatProfileAmount(currentAssignment?.billRate)} />
          </ProfileSection>
          <ProfileSection title={`Quick Stats · ${profileData.currentMonth}`}>
            <div className="grid grid-cols-2 gap-4">
              {[
                ["Present", presentDays, "bg-sky-50 text-sky-700"],
                ["Absent", absentDays, "bg-amber-50 text-amber-700"],
                ["Leave", leaveDays, "bg-emerald-50 text-emerald-700"],
                ["Earnings", formatProfileAmount(earnings), "bg-violet-50 text-violet-700"],
              ].map(([label, value, color]) => (
                <div key={String(label)} className="flex items-center gap-3">
                  <span className={`grid size-9 place-items-center rounded-md text-sm font-bold ${color}`}>{value}</span>
                  <span className="text-xs text-slate-600">{label}</span>
                </div>
              ))}
            </div>
          </ProfileSection>
        </div>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <ProfileSection title="Documents">
          <ProfileField label="Aadhaar Card" value={employee.aadhaarNumber} />
          <ProfileField label="PAN Card" value={employee.panNumber} />
          <ProfileField label="Bank Passbook" value={employee.bankName ? `${employee.bankName} · ${employee.bankAccountNumber ?? ""}` : employee.document1} />
          <ProfileField label="Employee Document" value={employee.document2} />
        </ProfileSection>
        <ProfileSection title="Recent Activity">
          {profileData.activity.length ? profileData.activity.slice(0, 5).map((item) => (
            <div key={item.id} className="flex flex-col gap-1 border-b border-slate-100 pb-3 last:border-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-medium text-slate-800">{item.details || item.action.replaceAll("_", " ")}</p>
                <p className="text-xs text-slate-500">by {item.actorName}</p>
              </div>
              <time className="shrink-0 text-xs text-slate-500">{formatProfileDate(item.createdAt)}</time>
            </div>
          )) : <p className="text-sm text-slate-500">No activity recorded.</p>}
        </ProfileSection>
      </div>
    </div>
  );
}