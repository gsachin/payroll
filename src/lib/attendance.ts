export const ATTENDANCE_STATUSES = [
  "PRESENT",
  "ABSENT",
  "HALF_DAY",
  "LEAVE",
  "WORK_FROM_HOME",
  "HOLIDAY",
] as const;

export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  PRESENT: "Present",
  ABSENT: "Absent",
  HALF_DAY: "Half Day",
  LEAVE: "Leave",
  WORK_FROM_HOME: "Work From Home",
  HOLIDAY: "Holiday",
};

export const ATTENDANCE_STATUS_OPTIONS = ATTENDANCE_STATUSES.map((status) => ({
  value: status,
  label: ATTENDANCE_STATUS_LABELS[status],
}));

export const ATTENDANCE_STATUS_STYLES: Record<AttendanceStatus, string> = {
  PRESENT: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  ABSENT: "bg-red-100 text-red-800 ring-red-200",
  HALF_DAY: "bg-amber-100 text-amber-800 ring-amber-200",
  LEAVE: "bg-sky-100 text-sky-800 ring-sky-200",
  WORK_FROM_HOME: "bg-indigo-100 text-indigo-800 ring-indigo-200",
  HOLIDAY: "bg-slate-100 text-slate-800 ring-slate-200",
};
