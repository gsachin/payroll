import { ProfileSection } from "@/components/employees/profile/ProfileField";
import { ProjectTable } from "./ClientProfileTables";
import type { ClientProject } from "./client-profile-types";

export default function ClientProjectsTab({
  projects,
}: {
  projects: ClientProject[];
}) {
  return (
    <ProfileSection title="Client Projects" className="mt-1">
      <ProjectTable projects={projects} />
    </ProfileSection>
  );
}
