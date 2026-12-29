import { OrganizationForm, PinForm, PreferencesForm } from "@/components/web/SettingsForms";
import { DeniedState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import { getSettingsView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

export default async function SettingsPage() {
  const { prisma, session, requestId } = await requirePageSession();
  let settings;
  try {
    settings = await getSettingsView(prisma, session.actor, requestId);
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    return (
      <ErrorState
        message={error instanceof Error ? error.message : "Unable to load settings."}
        requestId={requestId}
      />
    );
  }
  const canEditOrganization =
    session.actor.role === "SUPER_ADMIN" || session.actor.role === "ADMIN";

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Settings</h1>
        <p className="mt-1 text-sm text-slate-600">
          Account, preferences, organization profile and step-up security.
        </p>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Account</h2>
        <dl className="mt-4 grid gap-3 text-sm md:grid-cols-2">
          <div>
            <dt className="text-slate-500">Full name</dt>
            <dd className="font-medium">{settings.me.fullName}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Role</dt>
            <dd className="font-medium">{settings.me.role}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Organization</dt>
            <dd className="font-medium">{settings.me.orgName}</dd>
          </div>
          {settings.me.mobile ? (
            <div>
              <dt className="text-slate-500">Mobile</dt>
              <dd className="font-medium">{settings.me.mobile}</dd>
            </div>
          ) : null}
        </dl>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Preferences</h2>
        <div className="mt-4">
          <PreferencesForm
            locale={settings.preferences.locale}
            emailEnabled={settings.preferences.notificationPrefs.email === true}
          />
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Organization profile</h2>
        <div className="mt-4">
          {canEditOrganization ? (
            <OrganizationForm organization={settings.organization} />
          ) : (
            <DeniedState
              title="Organization editing denied"
              message="Only administrators can update the organization profile."
            />
          )}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Step-up PIN</h2>
        <p className="mt-1 text-sm text-slate-600">
          Confirm your password to set a 4-digit PIN for sensitive actions.
        </p>
        <div className="mt-4">
          <PinForm />
        </div>
      </section>
    </div>
  );
}
