import {
  EmptyProfileState,
  ProfileSection,
} from "@/components/employees/profile/ProfileField";

export default function ClientPaymentsTab() {
  return (
    <ProfileSection title="Payments" className="mt-1">
      <EmptyProfileState message="Payment records are not available in the system yet." />
    </ProfileSection>
  );
}
