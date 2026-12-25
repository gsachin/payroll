import { ProfileField, ProfileSection, formatProfileAmount, formatProfileDate } from "./ProfileField";
import type { EmployeeProfileRecord } from "./profile-types";

export default function EmploymentTab({ employee }: { employee: EmployeeProfileRecord }) {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <ProfileSection title="Employment Information">
        <ProfileField label="Designation" value={employee.designation} />
        <ProfileField label="Role / Category" value={employee.roleCategory} />
        <ProfileField label="Skill / Trade" value={employee.skillTrade} />
        <ProfileField label="Employment Type" value={employee.employmentType} />
        <ProfileField label="Salary Type" value={employee.salaryType} />
        <ProfileField label="Daily Wage" value={formatProfileAmount(employee.dailyWage ?? employee.labourRate)} />
        <ProfileField label="Labour Rate Type" value={employee.labourRateType?.replaceAll("_", " ")} />
        <ProfileField label="Overtime Rate" value={formatProfileAmount(employee.overtimeRate)} />
        <ProfileField label="Joining Date" value={formatProfileDate(employee.joiningDate)} />
        <ProfileField label="Employment Status" value={employee.employmentStatus} />
      </ProfileSection>
      <ProfileSection title="Statutory & Reporting Details">
        <ProfileField label="PF Number" value={employee.pfNumber} />
        <ProfileField label="ESI Number" value={employee.esiNumber} />
        <ProfileField label="UAN Number" value={employee.uanNumber} />
        <ProfileField label="Work Location" value={employee.workLocation} />
        <ProfileField label="Supervisor" value={employee.supervisor} />
        <ProfileField label="Organization" value={employee.organization?.name} />
        <ProfileField label="Account Role" value={employee.role.replaceAll("_", " ")} />
      </ProfileSection>
    </div>
  );
}