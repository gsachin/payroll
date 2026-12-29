import Link from "next/link";

import {
  ArchivePersonForm,
  DeleteTestPersonForm,
  UpdatePersonForm,
} from "@/components/web/PeopleForms";
import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import { getPersonView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

export default async function PersonDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { prisma, session, requestId } = await requirePageSession();
  const canManage =
    session.actor.role === "SUPER_ADMIN" || session.actor.role === "ADMIN";
  let person;
  try {
    person = await getPersonView(prisma, session.actor, id, requestId);
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    if (error instanceof DomainError && error.code === "NOT_FOUND") {
      return (
        <EmptyState
          title="Person not found"
          action={
            <Link href="/people" className="text-sm font-semibold text-indigo-700">
              Back to people
            </Link>
          }
        />
      );
    }
    return (
      <ErrorState
        message={error instanceof Error ? error.message : "Unable to load person."}
        requestId={requestId}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/people" className="text-sm font-semibold text-indigo-700">
          ← Back to people
        </Link>
        <h1 className="mt-2 text-2xl font-bold">{person.fullName}</h1>
        <p className="text-sm text-slate-600">
          {person.role} · {person.status} · Version {person.version}
        </p>
        {canManage ? (
          <Link
            href={`/people/${person.id}/exit`}
            className="mt-2 inline-block text-sm font-semibold text-indigo-700 hover:underline"
          >
            Exit and final settlement
          </Link>
        ) : null}
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Profile</h2>
        <dl className="mt-4 grid gap-3 text-sm md:grid-cols-2">
          <div>
            <dt className="text-slate-500">Email</dt>
            <dd>{person.email ?? "-"}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Mobile</dt>
            <dd>{person.mobile ?? "-"}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Joined on</dt>
            <dd>{person.joinedOn ?? "-"}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Exited on</dt>
            <dd>{person.exitedOn ?? "-"}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Bank account last 4</dt>
            <dd>{person.bankLast4 ?? "-"}</dd>
          </div>
          <div>
            <dt className="text-slate-500">ID last 4</dt>
            <dd>{person.idLast4 ?? "-"}</dd>
          </div>
        </dl>
      </section>

      {canManage ? (
        <>
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold">Update person</h2>
            <div className="mt-4">
              <UpdatePersonForm
                person={{
                  id: person.id,
                  fullName: person.fullName,
                  role: person.role,
                  ...(person.email ? { email: person.email } : {}),
                  ...(person.mobile ? { mobile: person.mobile } : {}),
                  version: person.version,
                }}
              />
            </div>
          </section>
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold">Archive person</h2>
            <div className="mt-4">
              <ArchivePersonForm
                person={{
                  id: person.id,
                  fullName: person.fullName,
                  role: person.role,
                  version: person.version,
                }}
              />
            </div>
          </section>
          <section className="rounded-xl border border-red-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-red-900">
              Delete test person
            </h2>
            <div className="mt-4">
              <DeleteTestPersonForm
                person={{
                  id: person.id,
                  fullName: person.fullName,
                  role: person.role,
                  version: person.version,
                }}
              />
            </div>
          </section>
        </>
      ) : (
        <DeniedState
          title="Read-only access"
          message="Only administrators can update, archive, or delete people."
        />
      )}
    </div>
  );
}
