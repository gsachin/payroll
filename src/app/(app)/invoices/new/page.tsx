import Link from "next/link";

import { CreateInvoiceForm } from "@/components/web/BillingForms";
import { DeniedState, EmptyState, ErrorState } from "@/components/web/states";
import { formatPaiseInr } from "@/server/domain/policy/rules";
import { DomainError } from "@/server/platform/errors";
import {
  listProjectsView,
  previewInvoiceView,
} from "@/server/web/queries";
import { requirePageSession } from "@/server/web/page-context";

function firstValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function NewInvoicePage({
  searchParams,
}: {
  searchParams: Promise<{
    projectId?: string | string[];
    month?: string | string[];
    kind?: string | string[];
  }>;
}) {
  const { prisma, session, requestId } = await requirePageSession();
  const canManage =
    session.actor.role === "SUPER_ADMIN" || session.actor.role === "ADMIN";
  if (!canManage) {
    return (
      <DeniedState message="Only administrators can preview or generate invoices." />
    );
  }
  const params = await searchParams;
  const projectId = firstValue(params.projectId);
  const month = firstValue(params.month);
  const kind = firstValue(params.kind) ?? "REGULAR";

  let projects: { id: string; name: string }[];
  try {
    const projectPage = await listProjectsView(
      prisma,
      session.actor,
      { limit: 200 },
      requestId,
    );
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
          error instanceof Error ? error.message : "Unable to load projects."
        }
        requestId={requestId}
      />
    );
  }

  const currentMonth = new Date().toISOString().slice(0, 7);
  const defaultMonth = month ?? currentMonth;
  let preview = null;
  let previewError: string | null = null;
  if (projectId) {
    try {
      preview = await previewInvoiceView(
        prisma,
        session.actor,
        { projectId, month: defaultMonth, kind },
        requestId,
      );
    } catch (error) {
      if (error instanceof DomainError && error.code === "FORBIDDEN") {
        return <DeniedState />;
      }
      previewError =
        error instanceof Error ? error.message : "Unable to preview invoice.";
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">New invoice</h1>
          <p className="text-sm text-slate-600">
            Preview billable attendance and generate a client invoice.
          </p>
        </div>
        <Link href="/invoices" className="text-sm font-semibold text-indigo-700">
          Back to invoices
        </Link>
      </div>

      {projects.length === 0 ? (
        <EmptyState
          title="No projects available"
          description="Create an active client project before generating an invoice."
        />
      ) : (
        <>
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold">Generate invoice</h2>
            <div className="mt-4">
              <CreateInvoiceForm
                projects={projects}
                defaultMonth={defaultMonth}
              />
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold">Preview</h2>
            <form method="get" className="mt-4 flex flex-wrap items-end gap-3">
              <div>
                <label
                  htmlFor="previewProject"
                  className="mb-1 block text-sm text-slate-700"
                >
                  Project
                </label>
                <select
                  id="previewProject"
                  name="projectId"
                  required
                  defaultValue={projectId ?? ""}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Select project</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="previewMonth"
                  className="mb-1 block text-sm text-slate-700"
                >
                  Month
                </label>
                <input
                  id="previewMonth"
                  name="month"
                  type="month"
                  defaultValue={defaultMonth}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="previewKind"
                  className="mb-1 block text-sm text-slate-700"
                >
                  Kind
                </label>
                <select
                  id="previewKind"
                  name="kind"
                  defaultValue={kind}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="REGULAR">Regular</option>
                  <option value="SUPPLEMENTARY">Supplementary</option>
                </select>
              </div>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
              >
                Preview
              </button>
            </form>

            {previewError ? (
              <div className="mt-4">
                <ErrorState message={previewError} requestId={requestId} />
              </div>
            ) : null}

            {preview ? (
              <div className="mt-5 space-y-4">
                {preview.warnings.length > 0 ? (
                  <ul className="list-inside list-disc text-sm text-amber-800">
                    {preview.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                ) : null}
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2">Employee</th>
                        <th className="px-3 py-2">Kind</th>
                        <th className="px-3 py-2">Line total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.lines.map((line, index) => (
                        <tr
                          key={`${line.workDate}-${index}`}
                          className="border-t border-slate-100"
                        >
                          <td className="px-3 py-2">{line.workDate}</td>
                          <td className="px-3 py-2">{line.name}</td>
                          <td className="px-3 py-2">{line.kind}</td>
                          <td className="px-3 py-2">
                            {formatPaiseInr(line.lineTotalPaise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <dl className="grid gap-2 text-sm md:grid-cols-3">
                  <div>
                    <dt className="text-slate-500">Subtotal</dt>
                    <dd>{formatPaiseInr(preview.subtotalPaise)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Tax</dt>
                    <dd>
                      {formatPaiseInr(preview.cgstPaise)} +{" "}
                      {formatPaiseInr(preview.sgstPaise)} +{" "}
                      {formatPaiseInr(preview.igstPaise)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Total</dt>
                    <dd className="font-semibold">
                      {formatPaiseInr(preview.totalPaise)}
                    </dd>
                  </div>
                </dl>
              </div>
            ) : !previewError ? (
              <p className="mt-4 text-sm text-slate-600">
                Choose a project and month to preview billable lines.
              </p>
            ) : null}
          </section>
        </>
      )}
    </div>
  );
}
