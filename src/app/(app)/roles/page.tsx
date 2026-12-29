import {
  CreateJobRoleForm,
  UpdateJobRoleForm,
} from "@/components/web/SetupForms";
import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import { formatPaiseInr } from "@/server/domain/policy/rules";
import { listJobRolesView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

export default async function RolesPage() {
  const { prisma, session, requestId } = await requirePageSession();
  const canManage =
    session.actor.role === "SUPER_ADMIN" || session.actor.role === "ADMIN";
  let roles;
  try {
    roles = await listJobRolesView(prisma, session.actor, {}, requestId);
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    return (
      <ErrorState
        message={error instanceof Error ? error.message : "Unable to load job roles."}
        requestId={requestId}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Job roles</h1>
        <p className="text-sm text-slate-600">
          Standard bill and cost rates for placements.
        </p>
      </div>

      {canManage ? (
        <details className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <summary className="cursor-pointer font-semibold text-indigo-700">
            Create job role
          </summary>
          <div className="mt-4">
            <CreateJobRoleForm />
          </div>
        </details>
      ) : (
        <DeniedState message="Only administrators can create or update job roles." />
      )}

      {roles.data.length === 0 ? (
        <EmptyState
          title="No job roles yet"
          description="Create roles such as helper, welder, or supervisor with their rates."
        />
      ) : (
        <div className="space-y-4">
          {roles.data.map((role) => (
            <article
              key={role.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">{role.name}</h2>
                  <p className="text-sm text-slate-600">
                    {role.code} · {role.active ? "Active" : "Inactive"} · Version{" "}
                    {role.version}
                  </p>
                  <p className="mt-1 text-sm text-slate-700">
                    Bill {formatPaiseInr(role.billRatePaise)} · Cost{" "}
                    {formatPaiseInr(role.costRatePaise)} · Night{" "}
                    {formatPaiseInr(role.nightAllowancePaise)} · Other{" "}
                    {formatPaiseInr(role.otherAllowancePaise)}
                  </p>
                </div>
              </div>
              {canManage ? (
                <details className="mt-4 rounded-lg border border-slate-200 p-4">
                  <summary className="cursor-pointer text-sm font-semibold text-indigo-700">
                    Edit role
                  </summary>
                  <div className="mt-4">
                    <UpdateJobRoleForm role={role} />
                  </div>
                </details>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
