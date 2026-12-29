import type { Prisma } from "../../../generated/prisma-target/client";
import { writeAuditLog } from "../../platform/audit";
import type { Actor } from "../../platform/auth";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError } from "../../platform/errors";
import { requireCapability } from "../identity/capabilities";
import { consumeStepUpGrant } from "../identity/stepUpService";
import { resolveEffectivePolicy } from "../policy/policyService";
import {
  calculateInvoiceDetailed,
  DEFAULT_POLICY_SNAPSHOT,
  GST_RATE_PERCENT,
  istMonthBounds,
  istToday,
  roundHalfUpRatio,
  splitTaxOnTaxable,
  type InvoiceDetailedResult,
  type IstMonthBounds,
  type PolicySnapshot,
  type Rational,
} from "../policy/rules";
import type {
  CreditNoteReq,
  InvoicePreviewQuery,
  InvoicesQuery,
  InvoiceReq,
  PaymentReq,
  PaymentsQuery,
  ReversalReq,
  VoidInvoiceReq,
} from "./billingSchemas";
import {
  decodeInvoiceCursor,
  decodePaymentCursor,
  encodeInvoiceCursor,
  encodePaymentCursor,
} from "./billingSchemas";

type AnyDb = DbClient | TargetPrismaClient;

const DEFAULT_LIMIT = 50;
const DUE_IN_DAYS = 30;

export type BillingContext = {
  readonly requestId: string;
  readonly sessionId: string | null;
  readonly stepUpGrant?: string | null;
  readonly rootPrisma: TargetPrismaClient;
};

export type InvoiceLineDto = {
  readonly id?: string;
  readonly workDate: string;
  readonly name: string;
  readonly kind: string;
  readonly dayFraction: number;
  readonly billRatePaise: number;
  readonly allowancePaise: number;
  readonly lineTotalPaise: number;
};

export type InvoiceDto = {
  readonly id?: string;
  readonly invoiceNumber?: string;
  readonly status?: string;
  readonly isOverdue?: boolean;
  readonly lines: readonly InvoiceLineDto[];
  readonly subtotalPaise: number;
  readonly cgstPaise: number;
  readonly sgstPaise: number;
  readonly igstPaise: number;
  readonly totalPaise: number;
  readonly outstandingPaise: number;
  readonly dueDate: string;
  readonly warnings: readonly string[];
  readonly version?: number;
  readonly kind?: string;
  readonly projectId?: string;
  readonly clientId?: string;
  readonly periodStart?: string;
  readonly periodEnd?: string;
  readonly issuedOn?: string;
  readonly fileId?: string;
  readonly voidReason?: string;
};

export type InvoiceListResult = {
  readonly data: InvoiceDto[];
  readonly meta: Record<string, unknown>;
};

// ---------------------------------------------------------------------------
// Small date, number and policy helpers (money stays in rules.ts)
// ---------------------------------------------------------------------------

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function formatDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function addDays(value: string, days: number): string {
  const date = dateOnly(value);
  date.setUTCDate(date.getUTCDate() + days);
  return formatDate(date);
}

/** Indian financial year: April to March, labelled like 2026-27. */
function fiscalYearFor(month: string): string {
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5, 7));
  const startYear = monthNumber >= 4 ? year : year - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

function monthBounds(month: string): IstMonthBounds {
  try {
    return istMonthBounds(month);
  } catch {
    throw new DomainError("VALIDATION_FAILED", "month must be YYYY-MM.", {
      fields: [
        { path: "month", code: "INVALID", message: "month must be YYYY-MM." },
      ],
    });
  }
}

function toRational(value: unknown): Rational | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const candidate = value as { numerator?: unknown; denominator?: unknown };
  const { numerator, denominator } = candidate;
  if (
    typeof numerator === "number" &&
    typeof denominator === "number" &&
    Number.isInteger(numerator) &&
    Number.isInteger(denominator) &&
    denominator > 0
  ) {
    return { numerator, denominator };
  }
  return null;
}

function fractionsToRecord(value: unknown): Record<string, Rational> {
  const output: Record<string, Rational> = {};
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    for (const [status, entry] of Object.entries(value)) {
      const rational = toRational(entry);
      if (rational) {
        output[status] = rational;
      }
    }
  }
  return output;
}

function snapshotFromRules(rules: Record<string, unknown>): PolicySnapshot {
  const pay = fractionsToRecord(rules.payDayFractions);
  const bill = fractionsToRecord(rules.billDayFractions);
  return {
    payDayFractions:
      Object.keys(pay).length > 0 ? pay : DEFAULT_POLICY_SNAPSHOT.payDayFractions,
    billDayFractions:
      Object.keys(bill).length > 0
        ? bill
        : DEFAULT_POLICY_SNAPSHOT.billDayFractions,
  };
}

/**
 * Exact decimal string (two places) for the numeric(3,2) day_fraction column.
 * The day fraction is a rate, not money; it is still computed with bigint
 * rounding so no floating point participates anywhere.
 */
function rationalToDecimal2(fraction: Rational): string {
  const cents = roundHalfUpRatio(
    BigInt(fraction.numerator) * BigInt(100),
    BigInt(fraction.denominator),
  );
  const whole = cents / BigInt(100);
  const remainder = (cents % BigInt(100)).toString().padStart(2, "0");
  return `${whole}.${remainder}`;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

// ---------------------------------------------------------------------------
// Shared loading
// ---------------------------------------------------------------------------

type BillableProject = {
  readonly id: string;
  readonly kind: string;
  readonly client_id: string | null;
};

type BillableClient = {
  readonly id: string;
  readonly name: string;
  readonly address_line: string;
  readonly city: string;
  readonly state: string;
  readonly state_code: string;
  readonly pin_code: string;
  readonly country: string;
  readonly gstin: string | null;
};

type Supplier = {
  readonly name: string;
  readonly legal_name: string | null;
  readonly address: string | null;
  readonly city: string | null;
  readonly state: string | null;
  readonly state_code: string | null;
  readonly pin_code: string | null;
  readonly country: string;
  readonly gstin: string | null;
};

async function loadProject(
  db: AnyDb,
  orgId: string,
  projectId: string,
): Promise<{ project: BillableProject; client: BillableClient }> {
  const project = await db.project.findFirst({
    where: { id: projectId, org_id: orgId },
    select: { id: true, kind: true, client_id: true },
  });
  if (!project) {
    throw new DomainError("NOT_FOUND", "Project was not found.");
  }
  // N-04: internal work is never invoiced.
  if (project.kind === "INTERNAL") {
    throw new DomainError(
      "BUSINESS_RULE",
      "Internal projects are never invoiced.",
      { details: { code: "INTERNAL_PROJECT" } },
    );
  }
  if (!project.client_id) {
    throw new DomainError(
      "BUSINESS_RULE",
      "The project has no client to invoice.",
      { details: { code: "NO_CLIENT" } },
    );
  }
  const client = await db.client.findFirst({
    where: { id: project.client_id, org_id: orgId },
    select: {
      id: true,
      name: true,
      address_line: true,
      city: true,
      state: true,
      state_code: true,
      pin_code: true,
      country: true,
      gstin: true,
    },
  });
  if (!client) {
    throw new DomainError(
      "BUSINESS_RULE",
      "The project's client was not found.",
      { details: { code: "NO_CLIENT" } },
    );
  }
  return { project, client };
}

async function loadSupplier(db: AnyDb, orgId: string): Promise<Supplier> {
  const org = await db.organization.findUnique({
    where: { id: orgId },
    select: {
      name: true,
      legal_name: true,
      address: true,
      city: true,
      state: true,
      state_code: true,
      pin_code: true,
      country: true,
      gstin: true,
    },
  });
  if (!org) {
    throw new DomainError("NOT_FOUND", "Organisation was not found.");
  }
  return org;
}

type BillableDay = {
  readonly id: string;
  readonly employee_id: string;
  readonly work_date: Date;
  readonly status: string;
  readonly is_night_shift: boolean;
  readonly bill_rate_paise: bigint;
  readonly night_allowance_paise: bigint;
  readonly other_allowance_paise: bigint;
};

type InvoiceDraft = {
  readonly bounds: IstMonthBounds;
  readonly days: readonly BillableDay[];
  readonly employeeNames: ReadonlyMap<string, string>;
  readonly detailed: InvoiceDetailedResult;
  readonly policyVersion: string;
  readonly policySnapshot: Record<string, unknown>;
  readonly allowancesBillable: boolean;
  readonly intraState: boolean;
  readonly sacCode: string;
  readonly existingRegularId: string | null;
};

/**
 * Server-side line selection: every attendance day of the project inside the
 * month that no live invoice line has claimed yet, priced with the day's own
 * snapshot rates (never repriced) under the effective policy.
 */
async function computeDraft(
  db: AnyDb,
  orgId: string,
  project: BillableProject,
  client: BillableClient,
  input: { readonly month: string; readonly kind: "REGULAR" | "SUPPLEMENTARY" },
): Promise<InvoiceDraft> {
  const bounds = monthBounds(input.month);
  const resolved = await resolveEffectivePolicy(db, orgId, {
    projectId: project.id,
    onDate: bounds.startDate,
  });
  const policy = snapshotFromRules(resolved.rules);
  const policyVersion =
    resolved.versionNo > 0 ? `v${resolved.versionNo}` : "unversioned";
  const allowancesBillable = resolved.rules.allowancesBillable === true;
  const sacCode =
    typeof resolved.rules.sacCode === "string" ? resolved.rules.sacCode : "";

  const supplier = await loadSupplier(db, orgId);
  const intraState =
    supplier.state_code !== null && supplier.state_code === client.state_code;

  const existingRegular = await db.invoice.findFirst({
    where: {
      org_id: orgId,
      project_id: project.id,
      period_start: dateOnly(bounds.startDate),
      kind: "REGULAR",
      status: { not: "VOID" },
    },
    select: { id: true },
  });

  const candidates = await db.attendance_day.findMany({
    where: {
      org_id: orgId,
      work_date: { gte: bounds.startUtc, lt: bounds.endUtcExclusive },
      placement: { project_id: project.id, voided_at: null },
    },
    select: {
      id: true,
      employee_id: true,
      work_date: true,
      status: true,
      is_night_shift: true,
      bill_rate_paise: true,
      night_allowance_paise: true,
      other_allowance_paise: true,
    },
    orderBy: [{ work_date: "asc" }, { shift_no: "asc" }],
  });

  let unclaimed = candidates;
  if (candidates.length > 0) {
    const claimed = await db.invoice_line.findMany({
      where: {
        kind: "ATTENDANCE",
        voided_at: null,
        attendance_day_id: { in: candidates.map((day) => day.id) },
      },
      select: { attendance_day_id: true },
    });
    const claimedIds = new Set(
      claimed.map((line) => line.attendance_day_id),
    );
    unclaimed = candidates.filter((day) => !claimedIds.has(day.id));
  }

  const employeeIds = [...new Set(unclaimed.map((day) => day.employee_id))];
  const employees =
    employeeIds.length > 0
      ? await db.user_account.findMany({
          where: { id: { in: employeeIds } },
          select: { id: true, full_name: true },
        })
      : [];
  const employeeNames = new Map(
    employees.map((employee) => [employee.id, employee.full_name]),
  );

  const detailed = calculateInvoiceDetailed(
    {
      // Every day carries its own snapshot bill rate; the base rate is only a
      // fallback and is never used to reprice a day.
      billRatePaise: 0,
      days: unclaimed.map((day) => ({
        status: day.status,
        isNightShift: day.is_night_shift,
        billRatePaise: Number(day.bill_rate_paise),
        nightAllowancePaise: Number(day.night_allowance_paise),
        otherAllowancePaise: Number(day.other_allowance_paise),
      })),
      allowancesBillable,
      intraState,
    },
    policy,
  );

  return {
    bounds,
    days: unclaimed,
    employeeNames,
    detailed,
    policyVersion,
    policySnapshot: {
      policyVersion,
      billDayFractions: resolved.rules.billDayFractions ?? {},
      allowancesBillable,
      intraState,
      sacCode,
      gstRatePercent: GST_RATE_PERCENT,
    },
    allowancesBillable,
    intraState,
    sacCode,
    existingRegularId: existingRegular?.id ?? null,
  };
}

function draftLines(draft: InvoiceDraft): InvoiceLineDto[] {
  return draft.days.map((day, index) => {
    const line = draft.detailed.lines[index];
    return {
      workDate: formatDate(day.work_date),
      name: draft.employeeNames.get(day.employee_id) ?? "",
      kind: "ATTENDANCE",
      dayFraction: Number(rationalToDecimal2(line.dayFraction)),
      billRatePaise: line.billRatePaise,
      allowancePaise: line.allowancePaise,
      lineTotalPaise: line.amountPaise,
    };
  });
}

// ---------------------------------------------------------------------------
// DTO assembly
// ---------------------------------------------------------------------------

type InvoiceRow = {
  readonly id: string;
  readonly org_id: string;
  readonly client_id: string;
  readonly project_id: string;
  readonly kind: string;
  readonly period_start: Date;
  readonly period_end: Date;
  readonly invoice_number: string;
  readonly status: string;
  readonly subtotal_paise: bigint;
  readonly cgst_paise: bigint;
  readonly sgst_paise: bigint;
  readonly igst_paise: bigint;
  readonly total_paise: bigint;
  readonly issued_on: Date;
  readonly due_date: Date;
  readonly void_reason: string | null;
  readonly file_id: string | null;
  readonly version: number;
  readonly place_of_supply: string;
  readonly supplier_snapshot: Prisma.JsonValue;
  readonly policy_snapshot: Prisma.JsonValue;
};

async function outstandingPaise(
  db: AnyDb,
  invoice: InvoiceRow,
): Promise<number> {
  // Outstanding = total − payments + reversals − credit notes (LLD 3.3).
  const payments = await db.invoice_payment.groupBy({
    by: ["entry_type"],
    where: { invoice_id: invoice.id },
    _sum: { amount_paise: true },
  });
  const creditNotes = await db.credit_note.aggregate({
    where: { invoice_id: invoice.id },
    _sum: { total_paise: true },
  });
  let paid = BigInt(0);
  let reversed = BigInt(0);
  for (const group of payments) {
    const sum = group._sum.amount_paise ?? BigInt(0);
    if (group.entry_type === "PAYMENT") {
      paid += sum;
    } else {
      reversed += sum;
    }
  }
  const credited = creditNotes._sum.total_paise ?? BigInt(0);
  return Number(invoice.total_paise - paid + reversed - credited);
}

async function loadLines(
  db: AnyDb,
  invoiceId: string,
): Promise<InvoiceLineDto[]> {
  const rows = await db.invoice_line.findMany({
    where: { invoice_id: invoiceId },
    select: {
      id: true,
      kind: true,
      day_fraction: true,
      bill_rate_paise: true,
      allowance_paise: true,
      line_total_paise: true,
      attendance_day: { select: { work_date: true, employee_id: true } },
    },
    orderBy: { attendance_day: { work_date: "asc" } },
  });
  const employeeIds = [
    ...new Set(rows.map((row) => row.attendance_day.employee_id)),
  ];
  const employees =
    employeeIds.length > 0
      ? await db.user_account.findMany({
          where: { id: { in: employeeIds } },
          select: { id: true, full_name: true },
        })
      : [];
  const names = new Map(
    employees.map((employee) => [employee.id, employee.full_name]),
  );
  return rows.map((row) => ({
    id: row.id,
    workDate: formatDate(row.attendance_day.work_date),
    name: names.get(row.attendance_day.employee_id) ?? "",
    kind: row.kind,
    dayFraction: row.day_fraction.toNumber(),
    billRatePaise: Number(row.bill_rate_paise),
    allowancePaise: Number(row.allowance_paise),
    lineTotalPaise: Number(row.line_total_paise),
  }));
}

async function toInvoiceDto(
  db: AnyDb,
  invoice: InvoiceRow,
): Promise<InvoiceDto> {
  const [lines, outstanding] = await Promise.all([
    loadLines(db, invoice.id),
    outstandingPaise(db, invoice),
  ]);
  const dueDate = formatDate(invoice.due_date);
  const today = istToday();
  return {
    id: invoice.id,
    invoiceNumber: invoice.invoice_number,
    status: invoice.status,
    isOverdue:
      invoice.status !== "VOID" && outstanding > 0 && dueDate < today,
    lines,
    subtotalPaise: Number(invoice.subtotal_paise),
    cgstPaise: Number(invoice.cgst_paise),
    sgstPaise: Number(invoice.sgst_paise),
    igstPaise: Number(invoice.igst_paise),
    totalPaise: Number(invoice.total_paise),
    outstandingPaise: outstanding,
    dueDate,
    warnings: [],
    version: invoice.version,
    kind: invoice.kind,
    projectId: invoice.project_id,
    clientId: invoice.client_id,
    periodStart: formatDate(invoice.period_start),
    periodEnd: formatDate(invoice.period_end),
    issuedOn: formatDate(invoice.issued_on),
    ...(invoice.file_id ? { fileId: invoice.file_id } : {}),
    ...(invoice.void_reason ? { voidReason: invoice.void_reason } : {}),
  };
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

export async function previewInvoice(
  db: AnyDb,
  actor: Actor,
  query: InvoicePreviewQuery,
): Promise<InvoiceDto> {
  requireCapability(actor, "invoices.create_void");
  const { project, client } = await loadProject(
    db,
    actor.orgId,
    query.projectId,
  );
  const draft = await computeDraft(db, actor.orgId, project, client, query);
  if (query.kind === "SUPPLEMENTARY" && !draft.existingRegularId) {
    throw new DomainError(
      "BUSINESS_RULE",
      "A regular invoice must exist before a supplementary invoice.",
      { details: { code: "NO_REGULAR_INVOICE" } },
    );
  }

  const warnings: string[] = [];
  if (draft.days.length === 0) {
    warnings.push("No attendance days are available to invoice.");
  }
  if (query.kind === "REGULAR" && draft.existingRegularId) {
    warnings.push(
      "A live regular invoice already exists for this project and month.",
    );
  }

  const issuedOn = istToday();
  const totalPaise = draft.detailed.invoiceTotalPaise;
  return {
    lines: draftLines(draft),
    subtotalPaise: draft.detailed.invoiceSubtotalPaise,
    cgstPaise: draft.detailed.cgstPaise,
    sgstPaise: draft.detailed.sgstPaise,
    igstPaise: draft.detailed.igstPaise,
    totalPaise,
    outstandingPaise: totalPaise,
    dueDate: addDays(issuedOn, DUE_IN_DAYS),
    isOverdue: false,
    warnings,
    kind: query.kind,
    projectId: project.id,
    clientId: client.id,
    periodStart: draft.bounds.startDate,
    periodEnd: draft.bounds.endDate,
    issuedOn,
  };
}

/**
 * Allocates the next invoice number for the financial year. The upsert locks
 * the number_series row until the transaction ends, so concurrent creates
 * serialise here and a rolled-back attempt leaves no gap (T40-04).
 */
async function allocateNumber(
  db: AnyDb,
  orgId: string,
  docType: "INVOICE" | "CREDIT_NOTE",
  fiscalYear: string,
): Promise<number> {
  const rows = await db.$queryRaw<Array<{ next_no: number }>>`
    INSERT INTO number_series (org_id, doc_type, fiscal_year, next_no)
    VALUES (${orgId}, ${docType}, ${fiscalYear}, 2)
    ON CONFLICT (org_id, doc_type, fiscal_year)
    DO UPDATE SET next_no = number_series.next_no + 1
    RETURNING next_no
  `;
  const row = rows[0];
  if (!row) {
    throw new DomainError(
      "INTERNAL_ERROR",
      "Could not allocate an invoice number.",
    );
  }
  return Number(row.next_no) - 1;
}

export async function createInvoice(
  db: AnyDb,
  actor: Actor,
  input: InvoiceReq,
  context: BillingContext,
): Promise<InvoiceDto> {
  requireCapability(actor, "invoices.create_void");
  const { project, client } = await loadProject(
    db,
    actor.orgId,
    input.projectId,
  );

  if (!context.stepUpGrant) {
    await writeAuditLog(context.rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "invoice.create",
      entityType: "invoice",
      entityId: null,
      result: "DENY",
      metadata: { reason: "step_up_required", projectId: project.id },
      requestId: context.requestId,
    });
    throw new DomainError(
      "STEP_UP_REQUIRED",
      "A valid X-Step-Up-Grant header is required.",
    );
  }
  if (!context.sessionId) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }

  const bounds = monthBounds(input.month);
  // One invoice attempt per project and period at a time: the duplicate guard
  // and the number allocation must not interleave (T40-04).
  await db.$queryRaw`
    SELECT pg_advisory_xact_lock(
      hashtextextended(${`${actor.orgId}:${project.id}:${bounds.startDate}`}, 0)
    ) IS NULL AS locked
  `;

  const existingRegular = await db.invoice.findFirst({
    where: {
      org_id: actor.orgId,
      project_id: project.id,
      period_start: dateOnly(bounds.startDate),
      kind: "REGULAR",
      status: { not: "VOID" },
    },
    select: { id: true, invoice_number: true },
  });
  if (input.kind === "REGULAR" && existingRegular) {
    // BILL-01: a duplicate live invoice returns 409 with the existing id.
    throw new DomainError(
      "DUPLICATE",
      "A live regular invoice already exists for this project and month.",
      {
        details: {
          invoiceId: existingRegular.id,
          invoiceNumber: existingRegular.invoice_number,
        },
      },
    );
  }
  if (input.kind === "SUPPLEMENTARY" && !existingRegular) {
    throw new DomainError(
      "BUSINESS_RULE",
      "A regular invoice must exist before a supplementary invoice.",
      { details: { code: "NO_REGULAR_INVOICE" } },
    );
  }

  await consumeStepUpGrant(db, {
    sessionId: context.sessionId,
    grant: context.stepUpGrant,
    action: "createInvoice",
    resourceId: project.id,
    orgId: actor.orgId,
    actorId: actor.id,
    requestId: context.requestId,
    onDeny: async (reason) => {
      await writeAuditLog(context.rootPrisma, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "invoice.create",
        entityType: "invoice",
        entityId: null,
        result: "DENY",
        metadata: { reason, grantAction: "createInvoice" },
        requestId: context.requestId,
      });
    },
  });

  const draft = await computeDraft(db, actor.orgId, project, client, input);
  if (draft.days.length === 0) {
    throw new DomainError(
      "BUSINESS_RULE",
      "No attendance days are available to invoice.",
      { details: { code: "NO_ATTENDANCE_DAYS" } },
    );
  }

  const fiscalYear = fiscalYearFor(input.month);
  const nextNo = await allocateNumber(db, actor.orgId, "INVOICE", fiscalYear);
  const invoiceNumber = `INV-${fiscalYear}-${String(nextNo).padStart(4, "0")}`;
  const issuedOn = istToday();
  const supplier = await loadSupplier(db, actor.orgId);
  const supplierSnapshot = {
    name: supplier.name,
    legalName: supplier.legal_name,
    address: supplier.address,
    city: supplier.city,
    state: supplier.state,
    stateCode: supplier.state_code,
    pinCode: supplier.pin_code,
    country: supplier.country,
    gstin: supplier.gstin,
  };
  const customerSnapshot = {
    name: client.name,
    addressLine: client.address_line,
    city: client.city,
    state: client.state,
    stateCode: client.state_code,
    pinCode: client.pin_code,
    country: client.country,
    gstin: client.gstin,
  };

  let created: InvoiceRow;
  try {
    created = await db.invoice.create({
      data: {
        org_id: actor.orgId,
        client_id: client.id,
        project_id: project.id,
        kind: input.kind,
        period_start: dateOnly(bounds.startDate),
        period_end: dateOnly(bounds.endDate),
        invoice_number: invoiceNumber,
        status: "GENERATED",
        supplier_snapshot: supplierSnapshot as Prisma.InputJsonValue,
        customer_snapshot: customerSnapshot as Prisma.InputJsonValue,
        place_of_supply: client.state_code,
        sac_code: draft.sacCode,
        subtotal_paise: BigInt(draft.detailed.invoiceSubtotalPaise),
        cgst_paise: BigInt(draft.detailed.cgstPaise),
        sgst_paise: BigInt(draft.detailed.sgstPaise),
        igst_paise: BigInt(draft.detailed.igstPaise),
        total_paise: BigInt(draft.detailed.invoiceTotalPaise),
        issued_on: dateOnly(issuedOn),
        due_date: dateOnly(addDays(issuedOn, DUE_IN_DAYS)),
        policy_snapshot: draft.policySnapshot as Prisma.InputJsonValue,
      },
    });

    for (const [index, day] of draft.days.entries()) {
      const line = draft.detailed.lines[index];
      await db.invoice_line.create({
        data: {
          invoice_id: created.id,
          kind: "ATTENDANCE",
          attendance_day_id: day.id,
          day_fraction: rationalToDecimal2(line.dayFraction),
          bill_rate_paise: BigInt(line.billRatePaise),
          allowance_paise: BigInt(line.allowancePaise),
          line_total_paise: BigInt(line.amountPaise),
        },
      });
    }
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      // ux_invline_day: another request claimed one of these days.
      throw new DomainError(
        "CONFLICT",
        "One of this project's days was claimed by another request.",
        { details: { code: "ATTENDANCE_DAY_CLAIMED" } },
      );
    }
    throw error;
  }

  await writeAuditLog(db, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "invoice.create",
    entityType: "invoice",
    entityId: created.id,
    result: "ALLOW",
    metadata: {
      invoiceNumber,
      projectId: project.id,
      month: input.month,
      kind: input.kind,
      totalPaise: draft.detailed.invoiceTotalPaise,
    },
    requestId: context.requestId,
  });

  return toInvoiceDto(db, created);
}

export async function listInvoices(
  db: AnyDb,
  actor: Actor,
  query: InvoicesQuery,
): Promise<InvoiceListResult> {
  requireCapability(actor, "invoices.view");
  const invoices = await db.invoice.findMany({
    where: {
      org_id: actor.orgId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.clientId ? { client_id: query.clientId } : {}),
      ...(query.projectId ? { project_id: query.projectId } : {}),
    },
    orderBy: [{ period_start: "desc" }, { id: "desc" }],
  });
  const cursor = query.cursor ? decodeInvoiceCursor(query.cursor) : null;
  const limit = query.limit ?? DEFAULT_LIMIT;
  const after = cursor
    ? invoices.filter((invoice) => {
        const start = formatDate(invoice.period_start);
        return (
          start < cursor.t || (start === cursor.t && invoice.id < cursor.i)
        );
      })
    : invoices;
  const page = after.slice(0, limit);
  const hasMore = after.length > limit;
  const last = page[page.length - 1];
  const data = await Promise.all(
    page.map((invoice) => toInvoiceDto(db, invoice)),
  );
  return {
    data,
    meta: {
      hasMore,
      ...(hasMore && last
        ? {
            nextCursor: encodeInvoiceCursor({
              t: formatDate(last.period_start),
              i: last.id,
            }),
          }
        : {}),
    },
  };
}

export async function getInvoice(
  db: AnyDb,
  actor: Actor,
  invoiceId: string,
): Promise<InvoiceDto> {
  requireCapability(actor, "invoices.view");
  const invoice = await db.invoice.findFirst({
    where: { id: invoiceId, org_id: actor.orgId },
  });
  if (!invoice) {
    throw new DomainError("NOT_FOUND", "Invoice was not found.");
  }
  return toInvoiceDto(db, invoice);
}

export async function voidInvoice(
  db: AnyDb,
  actor: Actor,
  invoiceId: string,
  input: VoidInvoiceReq,
  context: BillingContext,
): Promise<InvoiceDto> {
  requireCapability(actor, "invoices.create_void");
  const invoice = await db.invoice.findFirst({
    where: { id: invoiceId, org_id: actor.orgId },
  });
  if (!invoice) {
    throw new DomainError("NOT_FOUND", "Invoice was not found.");
  }

  if (!context.stepUpGrant) {
    await writeAuditLog(context.rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "invoice.void",
      entityType: "invoice",
      entityId: invoice.id,
      result: "DENY",
      metadata: { reason: "step_up_required" },
      requestId: context.requestId,
    });
    throw new DomainError(
      "STEP_UP_REQUIRED",
      "A valid X-Step-Up-Grant header is required.",
    );
  }
  if (invoice.status === "VOID") {
    throw new DomainError("CONFLICT", "This invoice is already void.");
  }
  const payments = await db.invoice_payment.count({
    where: { invoice_id: invoice.id },
  });
  const creditNotes = await db.credit_note.count({
    where: { invoice_id: invoice.id },
  });
  if (payments > 0 || creditNotes > 0) {
    // BILL-02: money already recorded against the invoice must be reversed
    // (T41) before the invoice itself can be voided.
    throw new DomainError(
      "CONFLICT",
      "An invoice with payments or credit notes cannot be voided.",
      { details: { payments, creditNotes } },
    );
  }
  if (invoice.version !== input.version) {
    throw new DomainError(
      "VERSION_CONFLICT",
      "Invoice was modified by another request.",
      { details: { currentVersion: invoice.version } },
    );
  }
  if (!context.sessionId) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }

  await consumeStepUpGrant(db, {
    sessionId: context.sessionId,
    grant: context.stepUpGrant,
    action: "voidInvoice",
    resourceId: invoice.id,
    orgId: actor.orgId,
    actorId: actor.id,
    requestId: context.requestId,
    onDeny: async (reason) => {
      await writeAuditLog(context.rootPrisma, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "invoice.void",
        entityType: "invoice",
        entityId: invoice.id,
        result: "DENY",
        metadata: { reason, grantAction: "voidInvoice" },
        requestId: context.requestId,
      });
    },
  });

  const updated = await db.invoice.updateMany({
    where: { id: invoice.id, version: invoice.version, status: { not: "VOID" } },
    data: {
      status: "VOID",
      void_reason: input.reason,
      version: { increment: 1 },
    },
  });
  if (updated.count !== 1) {
    const current = await db.invoice.findUnique({ where: { id: invoice.id } });
    throw new DomainError(
      "VERSION_CONFLICT",
      "Invoice was modified by another request.",
      { details: { currentVersion: current?.version ?? invoice.version } },
    );
  }
  await db.invoice_line.updateMany({
    where: { invoice_id: invoice.id, voided_at: null },
    data: { voided_at: new Date() },
  });

  await writeAuditLog(db, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "invoice.void",
    entityType: "invoice",
    entityId: invoice.id,
    result: "ALLOW",
    metadata: { reason: input.reason, version: invoice.version + 1 },
    requestId: context.requestId,
  });

  const voided = await db.invoice.findUniqueOrThrow({
    where: { id: invoice.id },
  });
  return toInvoiceDto(db, voided);
}

// ---------------------------------------------------------------------------
// Payments and credit notes (BILL-03)
// ---------------------------------------------------------------------------

export type PaymentDto = {
  readonly id: string;
  readonly entryType: "PAYMENT" | "REVERSAL";
  readonly amountPaise: number;
  readonly receivedOn: string;
  readonly method: string;
  readonly reference?: string;
};

export type PaymentListResult = {
  readonly data: PaymentDto[];
  readonly meta: Record<string, unknown>;
};

export type CreditNoteDto = {
  readonly id: string;
  readonly number: string;
  readonly totalPaise: number;
  readonly taxablePaise: number;
  readonly cgstPaise: number;
  readonly sgstPaise: number;
  readonly igstPaise: number;
  readonly invoiceId: string;
  readonly issuedOn: string;
  readonly reason: string;
  readonly fileId?: string;
};

type PaymentRow = {
  readonly id: string;
  readonly entry_type: string;
  readonly amount_paise: bigint;
  readonly received_on: Date;
  readonly method: string;
  readonly reference: string | null;
};

function paymentDto(row: PaymentRow): PaymentDto {
  return {
    id: row.id,
    entryType: row.entry_type === "REVERSAL" ? "REVERSAL" : "PAYMENT",
    amountPaise: Number(row.amount_paise),
    receivedOn: formatDate(row.received_on),
    method: row.method,
    ...(row.reference !== null ? { reference: row.reference } : {}),
  };
}

type InvoiceBalance = {
  readonly paidNet: bigint;
  readonly credited: bigint;
  readonly outstanding: bigint;
};

/**
 * Balance derived from the append-only payment ledger and credit notes.
 * Callers that change money must hold the invoice row lock first.
 */
async function invoiceBalance(
  db: AnyDb,
  invoice: InvoiceRow,
): Promise<InvoiceBalance> {
  const payments = await db.invoice_payment.groupBy({
    by: ["entry_type"],
    where: { invoice_id: invoice.id },
    _sum: { amount_paise: true },
  });
  const creditNotes = await db.credit_note.aggregate({
    where: { invoice_id: invoice.id },
    _sum: { total_paise: true },
  });
  let paid = BigInt(0);
  let reversed = BigInt(0);
  for (const group of payments) {
    const sum = group._sum.amount_paise ?? BigInt(0);
    if (group.entry_type === "PAYMENT") {
      paid += sum;
    } else {
      reversed += sum;
    }
  }
  const paidNet = paid - reversed;
  const credited = creditNotes._sum.total_paise ?? BigInt(0);
  const outstanding = invoice.total_paise - paidNet - credited;
  return { paidNet, credited, outstanding };
}

function statusForBalance(
  paidNet: bigint,
  outstanding: bigint,
): "GENERATED" | "PARTIALLY_PAID" | "PAID" {
  if (paidNet <= BigInt(0)) {
    // No money has been received (credit notes alone do not move the
    // payment-derived status).
    return "GENERATED";
  }
  return outstanding <= BigInt(0) ? "PAID" : "PARTIALLY_PAID";
}

/**
 * Locks the invoice row for a money change (BILL-03). Concurrent payments on
 * the same invoice serialise here, so the overpayment guard cannot race.
 */
async function lockInvoiceRow(
  db: AnyDb,
  orgId: string,
  invoiceId: string,
): Promise<InvoiceRow | null> {
  const locked = await db.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM invoice
    WHERE id = ${invoiceId}::uuid AND org_id = ${orgId}::uuid
    FOR UPDATE
  `;
  if (locked.length === 0) {
    return null;
  }
  return db.invoice.findUnique({ where: { id: invoiceId } });
}

async function requireMoneyStepUp(
  db: AnyDb,
  actor: Actor,
  context: BillingContext,
  auditAction: string,
  stepUpAction: "recordPayment" | "reversePayment" | "createCreditNote",
  invoiceId: string,
): Promise<void> {
  if (!context.stepUpGrant) {
    await writeAuditLog(context.rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: auditAction,
      entityType: "invoice",
      entityId: invoiceId,
      result: "DENY",
      metadata: { reason: "step_up_required", grantAction: stepUpAction },
      requestId: context.requestId,
    });
    throw new DomainError(
      "STEP_UP_REQUIRED",
      "A valid X-Step-Up-Grant header is required.",
    );
  }
  if (!context.sessionId) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  await consumeStepUpGrant(db, {
    sessionId: context.sessionId,
    grant: context.stepUpGrant,
    action: stepUpAction,
    resourceId: invoiceId,
    orgId: actor.orgId,
    actorId: actor.id,
    requestId: context.requestId,
    onDeny: async (reason) => {
      await writeAuditLog(context.rootPrisma, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: auditAction,
        entityType: "invoice",
        entityId: invoiceId,
        result: "DENY",
        metadata: { reason, grantAction: stepUpAction },
        requestId: context.requestId,
      });
    },
  });
}

function invoiceIsIntraState(invoice: InvoiceRow): boolean {
  const snapshot = invoice.policy_snapshot;
  if (
    snapshot !== null &&
    typeof snapshot === "object" &&
    !Array.isArray(snapshot)
  ) {
    const intraState = (snapshot as { intraState?: unknown }).intraState;
    if (typeof intraState === "boolean") {
      return intraState;
    }
  }
  const supplier = invoice.supplier_snapshot;
  if (
    supplier !== null &&
    typeof supplier === "object" &&
    !Array.isArray(supplier)
  ) {
    const stateCode = (supplier as { stateCode?: unknown }).stateCode;
    if (typeof stateCode === "string" && stateCode.length > 0) {
      return stateCode === invoice.place_of_supply.trim();
    }
  }
  return false;
}

export async function listPayments(
  db: AnyDb,
  actor: Actor,
  invoiceId: string,
  query: PaymentsQuery,
): Promise<PaymentListResult> {
  requireCapability(actor, "invoices.view");
  const invoice = await db.invoice.findFirst({
    where: { id: invoiceId, org_id: actor.orgId },
    select: { id: true },
  });
  if (!invoice) {
    throw new DomainError("NOT_FOUND", "Invoice was not found.");
  }
  const rows = await db.invoice_payment.findMany({
    where: { invoice_id: invoice.id },
    orderBy: [{ received_on: "asc" }, { id: "asc" }],
  });
  const cursor = query.cursor ? decodePaymentCursor(query.cursor) : null;
  const limit = query.limit ?? DEFAULT_LIMIT;
  const after = cursor
    ? rows.filter((row) => {
        const receivedOn = formatDate(row.received_on);
        return (
          receivedOn > cursor.t ||
          (receivedOn === cursor.t && row.id > cursor.i)
        );
      })
    : rows;
  const page = after.slice(0, limit);
  const hasMore = after.length > limit;
  const last = page[page.length - 1];
  return {
    data: page.map(paymentDto),
    meta: {
      hasMore,
      ...(hasMore && last
        ? {
            nextCursor: encodePaymentCursor({
              t: formatDate(last.received_on),
              i: last.id,
            }),
          }
        : {}),
    },
  };
}

export async function recordPayment(
  db: AnyDb,
  actor: Actor,
  invoiceId: string,
  input: PaymentReq,
  context: BillingContext,
): Promise<PaymentDto> {
  requireCapability(actor, "payments.record_reverse");
  const invoice = await lockInvoiceRow(db, actor.orgId, invoiceId);
  if (!invoice) {
    throw new DomainError("NOT_FOUND", "Invoice was not found.");
  }
  if (invoice.status === "VOID") {
    throw new DomainError(
      "CONFLICT",
      "A void invoice cannot receive payments.",
    );
  }
  await requireMoneyStepUp(
    db,
    actor,
    context,
    "payment.record",
    "recordPayment",
    invoice.id,
  );

  const balance = await invoiceBalance(db, invoice);
  const amount = BigInt(input.amountPaise);
  if (amount > balance.outstanding) {
    await writeAuditLog(context.rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "payment.record",
      entityType: "invoice_payment",
      entityId: null,
      result: "DENY",
      metadata: {
        reason: "overpayment",
        invoiceId: invoice.id,
        amountPaise: input.amountPaise,
      },
      requestId: context.requestId,
    });
    throw new DomainError(
      "BUSINESS_RULE",
      "Payment exceeds the outstanding balance.",
      {
        details: {
          code: "OVERPAYMENT",
          outstandingPaise: Number(balance.outstanding),
        },
      },
    );
  }

  const reference = (input.reference ?? "").trim();
  const hasReference = reference.length > 0;
  let payment: PaymentRow;
  try {
    payment = await db.invoice_payment.create({
      data: {
        invoice_id: invoice.id,
        entry_type: "PAYMENT",
        amount_paise: amount,
        received_on: dateOnly(input.receivedOn),
        method: input.method,
        reference: hasReference ? reference : null,
        recorded_by: actor.id,
      },
    });
    if (hasReference) {
      await db.payment_reference_claim.create({
        data: {
          org_id: actor.orgId,
          client_id: invoice.client_id,
          reference_norm: reference.toUpperCase(),
          payment_id: payment.id,
        },
      });
    }
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new DomainError(
        "DUPLICATE",
        "This payment reference is already in use for this client.",
        { details: { code: "DUPLICATE_REFERENCE" } },
      );
    }
    throw error;
  }

  const outstandingAfter = balance.outstanding - amount;
  await db.invoice.update({
    where: { id: invoice.id },
    data: {
      status: statusForBalance(balance.paidNet + amount, outstandingAfter),
      version: { increment: 1 },
    },
  });

  await writeAuditLog(db, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "payment.record",
    entityType: "invoice_payment",
    entityId: payment.id,
    result: "ALLOW",
    metadata: {
      invoiceId: invoice.id,
      amountPaise: input.amountPaise,
      method: input.method,
    },
    requestId: context.requestId,
  });

  return paymentDto(payment);
}

export async function reversePayment(
  db: AnyDb,
  actor: Actor,
  invoiceId: string,
  paymentId: string,
  input: ReversalReq,
  context: BillingContext,
): Promise<PaymentDto> {
  requireCapability(actor, "payments.record_reverse");
  const invoice = await lockInvoiceRow(db, actor.orgId, invoiceId);
  if (!invoice) {
    throw new DomainError("NOT_FOUND", "Invoice was not found.");
  }
  if (invoice.status === "VOID") {
    throw new DomainError(
      "CONFLICT",
      "A void invoice cannot have its payments reversed.",
    );
  }
  await requireMoneyStepUp(
    db,
    actor,
    context,
    "payment.reverse",
    "reversePayment",
    invoice.id,
  );

  const original = await db.invoice_payment.findFirst({
    where: { id: paymentId, invoice_id: invoice.id },
  });
  if (!original) {
    throw new DomainError("NOT_FOUND", "Payment was not found.");
  }
  if (original.entry_type !== "PAYMENT") {
    throw new DomainError("CONFLICT", "Only a payment entry can be reversed.");
  }
  const existingReversal = await db.invoice_payment.findFirst({
    where: { reversal_of: original.id },
    select: { id: true },
  });
  if (existingReversal) {
    throw new DomainError("CONFLICT", "This payment has already been reversed.");
  }

  let reversal: PaymentRow;
  try {
    reversal = await db.invoice_payment.create({
      data: {
        invoice_id: invoice.id,
        entry_type: "REVERSAL",
        amount_paise: original.amount_paise,
        received_on: original.received_on,
        method: original.method,
        reference: null,
        reversal_of: original.id,
        note: input.reason,
        recorded_by: actor.id,
      },
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new DomainError(
        "CONFLICT",
        "This payment has already been reversed.",
      );
    }
    throw error;
  }

  // Release the live reference claim so the corrected entry can reuse it.
  await db.payment_reference_claim.deleteMany({
    where: { payment_id: original.id },
  });

  const balance = await invoiceBalance(db, invoice);
  await db.invoice.update({
    where: { id: invoice.id },
    data: {
      status: statusForBalance(balance.paidNet, balance.outstanding),
      version: { increment: 1 },
    },
  });

  await writeAuditLog(db, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "payment.reverse",
    entityType: "invoice_payment",
    entityId: reversal.id,
    result: "ALLOW",
    metadata: {
      invoiceId: invoice.id,
      reversedPaymentId: original.id,
      amountPaise: Number(original.amount_paise),
      reason: input.reason,
    },
    requestId: context.requestId,
  });

  return paymentDto(reversal);
}

export async function createCreditNote(
  db: AnyDb,
  actor: Actor,
  invoiceId: string,
  input: CreditNoteReq,
  context: BillingContext,
): Promise<CreditNoteDto> {
  requireCapability(actor, "payments.record_reverse");
  const invoice = await lockInvoiceRow(db, actor.orgId, invoiceId);
  if (!invoice) {
    throw new DomainError("NOT_FOUND", "Invoice was not found.");
  }
  if (invoice.status === "VOID") {
    throw new DomainError("CONFLICT", "A void invoice cannot be credited.");
  }
  await requireMoneyStepUp(
    db,
    actor,
    context,
    "credit_note.create",
    "createCreditNote",
    invoice.id,
  );

  const lineIds = [...new Set(input.lines.map((line) => line.invoiceLineId))];
  const lines = await db.invoice_line.findMany({
    where: { invoice_id: invoice.id, id: { in: lineIds } },
    select: { id: true },
  });
  if (lines.length !== lineIds.length) {
    throw new DomainError(
      "NOT_FOUND",
      "An invoice line was not found on this invoice.",
    );
  }

  const taxable = input.lines.reduce(
    (sum, line) => sum + BigInt(line.taxablePaise),
    BigInt(0),
  );
  const split = splitTaxOnTaxable(
    Number(taxable),
    invoiceIsIntraState(invoice),
  );
  const total =
    taxable +
    BigInt(split.cgstPaise) +
    BigInt(split.sgstPaise) +
    BigInt(split.igstPaise);

  const issuedOn = istToday();
  const fiscalYear = fiscalYearFor(issuedOn.slice(0, 7));
  const nextNo = await allocateNumber(
    db,
    actor.orgId,
    "CREDIT_NOTE",
    fiscalYear,
  );
  const number = `CN-${fiscalYear}-${String(nextNo).padStart(4, "0")}`;

  let note: {
    id: string;
    number: string;
    invoice_id: string;
    issued_on: Date;
    reason: string;
    taxable_paise: bigint;
    cgst_paise: bigint;
    sgst_paise: bigint;
    igst_paise: bigint;
    total_paise: bigint;
    file_id: string | null;
  };
  try {
    note = await db.credit_note.create({
      data: {
        org_id: actor.orgId,
        invoice_id: invoice.id,
        number,
        issued_on: dateOnly(issuedOn),
        reason: input.reason,
        taxable_paise: taxable,
        cgst_paise: BigInt(split.cgstPaise),
        sgst_paise: BigInt(split.sgstPaise),
        igst_paise: BigInt(split.igstPaise),
        total_paise: total,
      },
    });
    for (const line of input.lines) {
      await db.credit_note_line.create({
        data: {
          credit_note_id: note.id,
          invoice_line_id: line.invoiceLineId,
          taxable_paise: BigInt(line.taxablePaise),
        },
      });
    }
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new DomainError(
        "CONFLICT",
        "An invoice line can only be credited once.",
      );
    }
    throw error;
  }

  const balance = await invoiceBalance(db, invoice);
  await db.invoice.update({
    where: { id: invoice.id },
    data: {
      status: statusForBalance(balance.paidNet, balance.outstanding),
      version: { increment: 1 },
    },
  });

  await writeAuditLog(db, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "credit_note.create",
    entityType: "credit_note",
    entityId: note.id,
    result: "ALLOW",
    metadata: {
      invoiceId: invoice.id,
      number,
      taxablePaise: Number(taxable),
      totalPaise: Number(total),
    },
    requestId: context.requestId,
  });

  return {
    id: note.id,
    number: note.number,
    totalPaise: Number(note.total_paise),
    taxablePaise: Number(note.taxable_paise),
    cgstPaise: Number(note.cgst_paise),
    sgstPaise: Number(note.sgst_paise),
    igstPaise: Number(note.igst_paise),
    invoiceId: note.invoice_id,
    issuedOn: formatDate(note.issued_on),
    reason: note.reason,
    ...(note.file_id ? { fileId: note.file_id } : {}),
  };
}
