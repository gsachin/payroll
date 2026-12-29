import Link from "next/link";

import { EmptyState, DeniedState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import { listPeopleView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string | string[];
    status?: string | string[];
    role?: string | string[];
  }>;
}) {
  const { prisma, session, requestId } = await requirePageSession();
  const params = await searchParams;
  const q = Array.isArray(params.q) ? params.q[0] : params.q;
  const status = Array.isArray(params.status) ? params.status[0] : params.status;
  const role = Array.isArray(params.role) ? params.role[0] : params.role;
  const canManage =
    session.actor.role === "SUPER_ADMIN" || session.actor.role === "ADMIN";

  let page;
  try {
    page = await listPeopleView(
      prisma,
      session.actor,
      {
        ...(q ? { q } : {}),
        ...(status ? { status } : {}),
        ...(role ? { role } : {}),
      },
      requestId,
    );
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    return (
      <ErrorState
        message={error instanceof Error ? error.message : "Unable to load people."}
        requestId={requestId}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">People</h1>
          <p className="text-sm text-slate-600">
            Employees and workspace accounts in your organization.
          </p>
        </div>
        {canManage ? (
          <div className="flex gap-2">
            <Link
              href="/people/import"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Import people
            </Link>
            <Link
              href="/people/new"
              className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              New person
            </Link>
          </div>
        ) : null}
      </div>

      <form method="get" className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-4">
        <input
          name="q"
          defaultValue={q ?? ""}
          placeholder="Name, email, mobile or code"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <select
          name="status"
          defaultValue={status ?? ""}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">Any status</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="INACTIVE">INACTIVE</option>
          <option value="ARCHIVED">ARCHIVED</option>
        </select>
        <select
          name="role"
          defaultValue={role ?? ""}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">Any role</option>
          <option value="SUPER_ADMIN">SUPER_ADMIN</option>
          <option value="ADMIN">ADMIN</option>
          <option value="SUPERVISOR">SUPERVISOR</option>
          <option value="EMPLOYEE">EMPLOYEE</option>
          <option value="VIEWER">VIEWER</option>
        </select>
        <button
          type="submit"
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
        >
          Search
        </button>
      </form>

      {page.data.length === 0 ? (
        <EmptyState
          title="No people found"
          description="Adjust the filters or add a new person to the organization."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Joined</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {page.data.map((person) => (
                <tr key={person.id} className="border-t border-slate-100">
                  <td className="px-4 py-3 font-medium">{person.fullName}</td>
                  <td className="px-4 py-3">{person.role}</td>
                  <td className="px-4 py-3">
                    {[person.email, person.mobile].filter(Boolean).join(" · ") || "-"}
                  </td>
                  <td className="px-4 py-3">{person.status}</td>
                  <td className="px-4 py-3">{person.joinedOn ?? "-"}</td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/people/${person.id}`}
                      className="font-semibold text-indigo-700 hover:underline"
                    >
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
