import { EmptyProfileState, ProfileField, ProfileSection, formatProfileAmount, formatProfileDate } from "./ProfileField";
import type { EmployeeProfileData, EmployeeProfileRecord } from "./profile-types";

export default function PayrollTab({
  employee,
  profileData,
}: {
  employee: EmployeeProfileRecord;
  profileData: EmployeeProfileData;
}) {
  const assignedRoleRate = profileData.assignments.find(
    (assignment) => assignment.status === "ACTIVE",
  )?.roleCostRate;
  const rate = assignedRoleRate ?? employee.dailyWage ?? employee.labourRate ?? 0;
  const gross = profileData.attendance.reduce((total, item) => {
    if (item.status === "PRESENT") return total + (item.costRate ?? rate);
    if (item.status === "HALF_DAY") return total + (item.costRate ?? rate) / 2;
    return total;
  }, 0);
  return (
    <div className="space-y-4">
      <ProfileSection title={`Payroll Summary · ${profileData.currentMonth}`}>
        <ProfileField label="Daily Rate" value={formatProfileAmount(rate)} />
        <ProfileField label="Gross Earnings" value={formatProfileAmount(gross)} />
        <ProfileField label="Present / Half Days" value={`${profileData.attendance.filter((item) => item.status === "PRESENT").length} / ${profileData.attendance.filter((item) => item.status === "HALF_DAY").length}`} />
        <ProfileField label="Salary Type" value={employee.salaryType} />
      </ProfileSection>
      <ProfileSection title="Attendance-based Earnings">
        {profileData.attendance.some((item) => item.status === "PRESENT" || item.status === "HALF_DAY") ? profileData.attendance.filter((item) => item.status === "PRESENT" || item.status === "HALF_DAY").map((item) => (
          <div key={item.id} className="grid gap-2 border-b border-slate-100 pb-3 text-sm last:border-0 last:pb-0 sm:grid-cols-3">
            <span className="font-medium text-slate-800">{formatProfileDate(item.date)}</span>
            <span className="text-slate-600">{item.status.replaceAll("_", " ")}</span>
            <span className="text-slate-600">{formatProfileAmount((item.costRate ?? rate) * (item.status === "HALF_DAY" ? 0.5 : 1))}</span>
          </div>
        )) : <EmptyProfileState message="No payable attendance records for this month." />}
      </ProfileSection>
    </div>
  );
}