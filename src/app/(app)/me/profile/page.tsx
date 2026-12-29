import Link from "next/link";

import { ProfileChangeForm } from "@/components/web/RequestsForms";
import { DeniedState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import { getMyProfileView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

export default async function MyProfilePage() {
  const { prisma, session, requestId } = await requirePageSession();
  let profile;
  try {
    profile = await getMyProfileView(prisma, session.actor, requestId);
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    return (
      <ErrorState
        message={
          error instanceof Error ? error.message : "Unable to load profile."
        }
        requestId={requestId}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">My profile</h1>
          <p className="text-sm text-slate-600">
            Review your account details and request changes.
          </p>
        </div>
        <Link href="/requests" className="text-sm font-semibold text-indigo-700">
          My requests
        </Link>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Profile</h2>
        <dl className="mt-4 grid gap-3 text-sm md:grid-cols-2">
          <div>
            <dt className="text-slate-500">Full name</dt>
            <dd className="font-medium">{profile.fullName}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Role</dt>
            <dd className="font-medium">{profile.role}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Organization</dt>
            <dd className="font-medium">{profile.orgName}</dd>
          </div>
          {profile.mobile ? (
            <div>
              <dt className="text-slate-500">Mobile</dt>
              <dd className="font-medium">{profile.mobile}</dd>
            </div>
          ) : null}
          {profile.bankLast4 ? (
            <div>
              <dt className="text-slate-500">Bank account</dt>
              <dd className="font-medium">ending {profile.bankLast4}</dd>
            </div>
          ) : null}
          {profile.idLast4 ? (
            <div>
              <dt className="text-slate-500">ID number</dt>
              <dd className="font-medium">ending {profile.idLast4}</dd>
            </div>
          ) : null}
        </dl>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Request profile change</h2>
        <p className="mt-1 text-sm text-slate-600">
          Changes to mobile, bank details or ID number require step-up PIN
          verification. Submitted values are redacted from request views.
        </p>
        <div className="mt-4">
          <ProfileChangeForm />
        </div>
      </section>
    </div>
  );
}
