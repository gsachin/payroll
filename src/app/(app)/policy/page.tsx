import Link from "next/link";

import { CreatePolicyVersionForm } from "@/components/web/AdminForms";
import { DeniedState, ErrorState } from "@/components/web/states";
import { DomainError } from "@/server/platform/errors";
import { getPolicyView, listProjectsView } from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

function firstValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function PolicyPage({
  searchParams,
}: {
  searchParams: Promise<{ projectId?: string | string[] }>;
}) {
  const { prisma, session, requestId } = await requirePageSession();
  const params = await searchParams;
  const projectId = firstValue(params.projectId);
  let policy;
  let projects: { id: string; name: string }[];
  try {
    const [policyResult, projectPage] = await Promise.all([
      getPolicyView(
        prisma,
        session.actor,
        projectId ? { projectId } : {},
        requestId,
      ),
      listProjectsView(prisma, session.actor, { limit: 200 }, requestId),
    ]);
    policy = policyResult;
    projects = projectPage.data.map((project) => ({
      id: project.id,
      name: project.name,
    }));
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN") {
      return <DeniedState />;
    }
    return (
      <ErrorState
        message={
          error instanceof Error ? error.message : "Unable to load policy."
        }
        requestId={requestId}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Policy configuration</h1>
        <p className="text-sm text-slate-600">
          Effective payroll, billing and leave policy rules by scope.
        </p>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Effective policy</h2>
            <p className="mt-1 text-sm text-slate-600">
              Version {policy.versionNo} · Effective from {policy.effectiveFrom}
              {policy.projectId ? " · Project override" : " · Organization"}
            </p>
          </div>
          <form method="get" className="flex items-end gap-2">
            <div>
              <label
                htmlFor="policyViewProject"
                className="mb-1 block text-xs text-slate-600"
              >
                View scope
              </label>
              <select
                id="policyViewProject"
                name="projectId"
                defaultValue={projectId ?? ""}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Organization default</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
            >
              Show
            </button>
          </form>
        </div>
        <pre className="mt-4 overflow-x-auto rounded-lg bg-slate-950 p-4 text-xs text-slate-100">
          {JSON.stringify(policy.rules, null, 2)}
        </pre>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Create policy version</h2>
        <div className="mt-4">
          <CreatePolicyVersionForm projects={projects} />
        </div>
      </section>

      <Link href="/settings" className="text-sm font-semibold text-indigo-700">
        Back to settings
      </Link>
    </div>
  );
}
