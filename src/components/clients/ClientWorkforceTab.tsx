import {
  EmptyProfileState,
  ProfileSection,
} from "@/components/employees/profile/ProfileField";
import { getStatusClassName } from "./ClientProfileTables";
import type { WorkforceMember } from "./client-profile-types";

export default function ClientWorkforceTab({
  workforce,
}: {
  workforce: WorkforceMember[];
}) {
  return (
    <ProfileSection title="Assigned Workforce" className="mt-1">
      {workforce.length === 0 ? (
        <EmptyProfileState message="No employees are assigned to this client's active projects." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Employee</th>
                <th className="px-4 py-3 font-semibold">Employee Code</th>
                <th className="px-4 py-3 font-semibold">Projects</th>
                <th className="px-4 py-3 font-semibold">Role</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {workforce.map((member) => (
                <tr key={member.id} className="border-t border-slate-100">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{member.name}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {member.mobileNumber ?? "—"}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {member.employeeCode ?? "—"}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {member.projects.join(", ")}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {member.roles.join(", ") || "—"}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${getStatusClassName(member.employmentStatus)}`}
                    >
                      {member.employmentStatus.replaceAll("_", " ")}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </ProfileSection>
  );
}
