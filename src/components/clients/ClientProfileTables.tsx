import {
  EmptyProfileState,
  formatProfileDate,
} from "@/components/employees/profile/ProfileField";
import type { ClientActivity, ClientProject } from "./client-profile-types";

export function getStatusClassName(status: string) {
  switch (status) {
    case "ACTIVE":
      return "bg-emerald-50 text-emerald-700";
    case "COMPLETED":
      return "bg-blue-50 text-blue-700";
    case "ON_HOLD":
      return "bg-amber-50 text-amber-700";
    case "CANCELLED":
    case "INACTIVE":
      return "bg-slate-100 text-slate-600";
    default:
      return "bg-violet-50 text-violet-700";
  }
}

export function ProjectTable({ projects }: { projects: ClientProject[] }) {
  if (projects.length === 0) {
    return (
      <EmptyProfileState message="No projects are recorded for this client." />
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[650px] text-left text-sm">
        <thead className="bg-slate-50 text-xs text-slate-500">
          <tr>
            <th className="px-4 py-3 font-semibold">Project</th>
            <th className="px-4 py-3 font-semibold">Status</th>
            <th className="px-4 py-3 font-semibold">Start Date</th>
            <th className="px-4 py-3 font-semibold">End Date</th>
          </tr>
        </thead>
        <tbody>
          {projects.map((project) => (
            <tr key={project.id} className="border-t border-slate-100">
              <td className="px-4 py-3">
                <p className="font-medium text-slate-900">{project.name}</p>
                {project.code ? (
                  <p className="mt-1 text-xs text-slate-500">{project.code}</p>
                ) : null}
              </td>
              <td className="px-4 py-3">
                <span
                  className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${getStatusClassName(project.status)}`}
                >
                  {project.status.replaceAll("_", " ")}
                </span>
              </td>
              <td className="px-4 py-3 text-slate-600">
                {formatProfileDate(project.startDate)}
              </td>
              <td className="px-4 py-3 text-slate-600">
                {formatProfileDate(project.endDate)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ActivityList({ activity }: { activity: ClientActivity[] }) {
  if (activity.length === 0) {
    return (
      <EmptyProfileState message="No project, assignment, or invoice activity is recorded." />
    );
  }

  return (
    <div className="divide-y divide-slate-100">
      {activity.map((item) => (
        <div
          key={item.id}
          className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between"
        >
          <div>
            <p className="text-sm font-semibold text-slate-800">{item.title}</p>
            <p className="mt-1 text-xs text-slate-500">{item.detail}</p>
          </div>
          <time className="shrink-0 text-xs text-slate-500">
            {formatProfileDate(item.createdAt)}
          </time>
        </div>
      ))}
    </div>
  );
}
