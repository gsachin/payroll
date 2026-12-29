import {
  CreateLeaveTypeForm,
  UpdateLeaveTypeForm,
} from "@/components/web/AdminForms";
import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import { listLeaveTypesView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

export default async function LeaveTypesPage() {
  const { prisma, session, requestId } = await requirePageSession();
  const canManage =
    session.actor.role === "SUPER_ADMIN" || session.actor.role === "ADMIN";
  let page;
  try {
    page = await listLeaveTypesView(prisma, session.actor, { limit: 200 }, requestId);
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    return (
      <ErrorState
        message={
          error instanceof Error
            ? error.message
            : "Unable to load leave types."
        }
        requestId={requestId}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Leave types</h1>
        <p className="text-sm text-slate-600">
          Configure paid, billable and annual leave entitlements.
        </p>
      </div>

      {canManage ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">Create leave type</h2>
          <div className="mt-4">
            <CreateLeaveTypeForm />
          </div>
        </section>
      ) : (
        <DeniedState message="Only administrators can create or update leave types." />
      )}

      {page.data.length === 0 ? (
        <EmptyState
          title="No leave types yet"
          description="Create leave types such as casual leave, sick leave or earned leave."
        />
      ) : (
        <div className="space-y-4">
          {page.data.map((leaveType) => (
            <article
              key={leaveType.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <h2 className="text-lg font-semibold">
                  {leaveType.name} ({leaveType.code})
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Annual days: {leaveType.annualDays} ·{" "}
                  {leaveType.paid ? "Paid" : "Unpaid"} ·{" "}
                  {leaveType.billable ? "Billable" : "Non-billable"} ·{" "}
                  {leaveType.active ? "Active" : "Inactive"}
                </p>
              </div>
              {canManage ? (
                <details className="mt-4 rounded-lg border border-slate-200 p-4">
                  <summary className="cursor-pointer text-sm font-semibold text-indigo-700">
                    Edit leave type
                  </summary>
                  <div className="mt-4">
                    <UpdateLeaveTypeForm leaveType={leaveType} />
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
