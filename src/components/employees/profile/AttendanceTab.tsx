import { EmptyProfileState, ProfileSection, formatProfileDate } from "./ProfileField";
import type { EmployeeProfileData } from "./profile-types";

export default function AttendanceTab({ profileData }: { profileData: EmployeeProfileData }) {
  return (
    <ProfileSection title={`Attendance · ${profileData.currentMonth}`}>
      {profileData.attendance.length ? profileData.attendance.map((record) => (
        <div key={record.id} className="grid gap-2 border-b border-slate-100 pb-3 text-sm last:border-0 last:pb-0 sm:grid-cols-[1fr_1fr_1fr_2fr] sm:items-center">
          <span className="font-medium text-slate-800">{formatProfileDate(record.date)}</span>
          <span className="text-slate-600">{record.status.replaceAll("_", " ")}</span>
          <span className="text-slate-600">Cost: {record.costRate ?? "—"}</span>
          <span className="text-slate-500">{record.notes || "—"}</span>
        </div>
      )) : <EmptyProfileState message="No attendance records for this month." />}
    </ProfileSection>
  );
}