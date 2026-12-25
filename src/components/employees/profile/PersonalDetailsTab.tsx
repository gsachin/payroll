import { ProfileField, ProfileSection, formatProfileDate } from "./ProfileField";
import type { EmployeeProfileRecord } from "./profile-types";

export default function PersonalDetailsTab({ employee }: { employee: EmployeeProfileRecord }) {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <ProfileSection title="Personal Information">
        <ProfileField label="Full Name" value={employee.name} />
        <ProfileField label="Employee Code" value={employee.employeeCode} />
        <ProfileField label="Date of Birth" value={formatProfileDate(employee.dateOfBirth)} />
        <ProfileField label="Gender" value={employee.gender} />
        <ProfileField label="Father / Husband Name" value={employee.fatherOrHusbandName} />
        <ProfileField label="Marital Status" value={employee.maritalStatus} />
        <ProfileField label="Blood Group" value={employee.bloodGroup} />
        <ProfileField label="Nationality" value={employee.nationality} />
        <ProfileField label="Mobile Number" value={employee.mobileNumber} />
        <ProfileField label="Email" value={employee.email} />
      </ProfileSection>
      <div className="space-y-4">
        <ProfileSection title="Address">
          <ProfileField label="Current Address" value={employee.currentAddress} />
          <ProfileField label="Permanent Address" value={employee.permanentAddress} />
          <ProfileField label="Address Line 1" value={employee.addressLine1} />
          <ProfileField label="Address Line 2" value={employee.addressLine2} />
          <ProfileField label="City" value={employee.city} />
          <ProfileField label="State" value={employee.state} />
          <ProfileField label="Pincode" value={employee.pincode} />
          <ProfileField label="Other Address" value={employee.address} />
        </ProfileSection>
        <ProfileSection title="Emergency Contact">
          <ProfileField label="Contact Name" value={employee.emergencyContactName} />
          <ProfileField label="Contact Number" value={employee.emergencyContactNumber} />
          <ProfileField label="Relation" value={employee.emergencyContactRelation} />
        </ProfileSection>
      </div>
    </div>
  );
}