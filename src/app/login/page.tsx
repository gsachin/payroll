import LoginForm from "@/components/LoginForm";
import { OfflineNotice } from "@/components/web/OfflineNotice";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const params = await searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
  const next =
    rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//")
      ? rawNext
      : undefined;

  return (
    <div className="flex min-h-full flex-1 items-center justify-center bg-gradient-to-br from-slate-100 via-white to-indigo-50 px-4 py-12">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-8">
          <p className="text-sm font-semibold uppercase tracking-wide text-indigo-600">
            Admin Portal
          </p>
          <h1 className="mt-2 text-3xl font-bold text-slate-900">
            Sign in to continue
          </h1>
          <p className="mt-2 text-slate-600">
            Use your account credentials to access the workspace.
          </p>
        </div>
        <div className="mb-4">
          <OfflineNotice />
        </div>
        <LoginForm next={next} />
      </section>
    </div>
  );
}
