import { EmptyProfileState, ProfileSection, formatProfileAmount, formatProfileDate } from "./ProfileField";
import type { EmployeeProfileData } from "./profile-types";

export default function ExpensesTab({ profileData }: { profileData: EmployeeProfileData }) {
  const attendanceExpenses = profileData.attendance.filter((record) => record.expenses || record.expensesRecoverable);
  return (
    <div className="space-y-4">
      <ProfileSection title="Advances">
        {profileData.advances.length ? profileData.advances.map((advance) => (
          <div key={advance.id} className="grid gap-2 border-b border-slate-100 pb-3 text-sm last:border-0 last:pb-0 sm:grid-cols-4">
            <span className="font-medium text-slate-800">{formatProfileDate(advance.date)}</span>
            <span className="text-slate-700">{formatProfileAmount(advance.amount)}</span>
            <span className="text-slate-600">{advance.projectName} · {advance.clientName}</span>
            <span className="text-slate-500">{advance.reason || advance.notes || "—"}</span>
          </div>
        )) : <EmptyProfileState message="No advances recorded for this employee." />}
      </ProfileSection>
      <ProfileSection title="Attendance Expenses">
        {attendanceExpenses.length ? attendanceExpenses.map((record) => (
          <div key={record.id} className="grid gap-2 border-b border-slate-100 pb-3 text-sm last:border-0 last:pb-0 sm:grid-cols-3">
            <span className="font-medium text-slate-800">{formatProfileDate(record.date)}</span>
            <span className="text-slate-600">Expense: {formatProfileAmount(record.expenses)}</span>
            <span className="text-slate-600">Recoverable: {formatProfileAmount(record.expensesRecoverable)}</span>
          </div>
        )) : <EmptyProfileState message="No attendance expenses recorded for this month." />}
      </ProfileSection>
    </div>
  );
}