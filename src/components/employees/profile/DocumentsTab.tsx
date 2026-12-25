import { ProfileField, ProfileSection } from "./ProfileField";
import type { EmployeeProfileRecord } from "./profile-types";

export default function DocumentsTab({ employee }: { employee: EmployeeProfileRecord }) {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <ProfileSection title="Identity Documents">
        <ProfileField label="Aadhaar Number" value={employee.aadhaarNumber} />
        <ProfileField label="PAN Number" value={employee.panNumber} />
        <ProfileField label="Document 1" value={employee.document1} />
        <ProfileField label="Document 2" value={employee.document2} />
      </ProfileSection>
      <ProfileSection title="Bank Details">
        <ProfileField label="Bank Name" value={employee.bankName} />
        <ProfileField label="Branch Name" value={employee.branchName} />
        <ProfileField label="Account Number" value={employee.bankAccountNumber} />
        <ProfileField label="IFSC Code" value={employee.ifscCode} />
      </ProfileSection>
    </div>
  );
}