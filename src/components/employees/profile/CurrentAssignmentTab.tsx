import { EmptyProfileState, ProfileField, ProfileSection, formatProfileAmount, formatProfileDate } from "./ProfileField";
import type { EmployeeProfileData, EmployeeProfileRecord } from "./profile-types";

export default function CurrentAssignmentTab({
  employee,
  profileData,
}: {
  employee: EmployeeProfileRecord;
  profileData: EmployeeProfileData;
}) {
  if (!profileData.assignments.length) {
    return <ProfileSection title="Assignment History"><EmptyProfileState message="No project assignments are recorded for this employee." /></ProfileSection>;
  }
  return (
    <div className="space-y-4">
      {profileData.assignments.map((assignment) => (
        <ProfileSection key={assignment.id} title={`${assignment.projectName} · ${assignment.clientName}`}>
          <div className="grid gap-3 md:grid-cols-2">
            <ProfileField label="Status" value={assignment.status} />
            <ProfileField label="Role on Site" value={assignment.jobRoleName ?? employee.designation} />
            <ProfileField label="Supervisor" value={assignment.supervisorName ?? employee.supervisor} />
            <ProfileField label="Date of Assignment" value={formatProfileDate(assignment.startDate)} />
            <ProfileField label="End Date" value={formatProfileDate(assignment.endDate)} />
            <ProfileField label="Billing Rate" value={formatProfileAmount(assignment.billRate)} />
            <ProfileField label="Cost Rate" value={formatProfileAmount(assignment.costRate)} />
          </div>
        </ProfileSection>
      ))}
    </div>
  );
}