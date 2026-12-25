import { EmptyProfileState, ProfileSection } from "./ProfileField";

export default function NotesTab() {
  return (
    <ProfileSection title="Notes">
      <EmptyProfileState message="No employee notes have been added." />
    </ProfileSection>
  );
}