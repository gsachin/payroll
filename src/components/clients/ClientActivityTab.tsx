import { ProfileSection } from "@/components/employees/profile/ProfileField";
import { ActivityList } from "./ClientProfileTables";
import type { ClientActivity } from "./client-profile-types";

export default function ClientActivityTab({
  activity,
}: {
  activity: ClientActivity[];
}) {
  return (
    <ProfileSection title="Client Activity" className="mt-1">
      <ActivityList activity={activity} />
    </ProfileSection>
  );
}
