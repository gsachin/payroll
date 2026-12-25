import {
  EmptyProfileState,
  ProfileSection,
} from "@/components/employees/profile/ProfileField";

export default function ClientDocumentsTab() {
  return (
    <ProfileSection title="Documents" className="mt-1">
      <EmptyProfileState message="Client document records are not available in the system yet." />
    </ProfileSection>
  );
}
