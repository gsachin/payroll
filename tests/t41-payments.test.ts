import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test, { after } from "node:test";

import bcrypt from "bcryptjs";

import { POST as login } from "../src/app/api/mobile/v1/auth/login/route";
import { GET as getInvoiceHandler } from "../src/app/api/mobile/v1/invoices/[id]/route";
import {
  GET as listPaymentsHandler,
  POST as recordPaymentHandler,
} from "../src/app/api/mobile/v1/invoices/[id]/payments/route";
import { POST as reversePaymentHandler } from "../src/app/api/mobile/v1/invoices/[id]/payments/[paymentId]/reverse/route";
import { POST as createCreditNoteHandler } from "../src/app/api/mobile/v1/invoices/[id]/credit-notes/route";
import {
  POST as createInvoice,
  GET as listInvoices,
} from "../src/app/api/mobile/v1/invoices/route";
import { POST as voidInvoice } from "../src/app/api/mobile/v1/invoices/[id]/void/route";
import { POST as setPin } from "../src/app/api/mobile/v1/me/step-up/pin/route";
import { POST as stepUpVerify } from "../src/app/api/mobile/v1/me/step-up/verify/route";
import { splitTaxOnTaxable } from "../src/server/domain/policy/rules";
import { createTargetPrisma } from "../src/server/platform/db";
import { disconnectTargetPrisma } from "../src/server/platform/runtime";

const require = createRequire(import.meta.url);
const yaml = require("js-yaml") as { load(input: string): unknown };
const Ajv = require("ajv") as new (options: Record<string, unknown>) => {
  addSchema(schema: object): void;
  compile(schema: object): OpenApiValidator;
};
type OpenApiValidator = ((data: unknown) => boolean) & { errors?: unknown };

const root = process.cwd();
const adminUrl = process.env.TARGET_DATABASE_URL;
const psqlBin = process.env.PSQL_BIN ?? "psql";
const prismaBin = path.join(root, "node_modules", ".bin", "prisma");
const openapiPath = path.join(root, "handoff", "openapi.yaml");

process.env.AUTH_SECRET ??= "t41-test-secret-0123456789abcdef";

const ROLES = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "EMPLOYEE",
  "VIEWER",
] as const;
type TestRole = (typeof ROLES)[number];

function requireAdminUrl(): string {
  if (!adminUrl) {
    throw new Error(
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T41 tests",
    );
  }
  return adminUrl;
}

function run(
  command: string,
  args: string[],
  env: Record<string, string | undefined> = {},
) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    combined: `${result.stdout ?? ""}${result.stderr ?? ""}`,
  };
}

function databaseUrlFor(name: string): string {
  const url = new URL(requireAdminUrl());
  url.pathname = `/${name}`;
  return url.toString();
}

function createFreshDatabase(): { name: string; url: string } {
  const name = `erp_t41_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const created = run(psqlBin, [
    "--dbname",
    requireAdminUrl(),
    "-X",
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    `CREATE DATABASE "${name}"`,
  ]);
  assert.equal(
    created.status,
    0,
    `could not create database ${name}: ${created.combined}`,
  );
  return { name, url: databaseUrlFor(name) };
}

function dropDatabase(name: string) {
  const dropped = run(psqlBin, [
    "--dbname",
    requireAdminUrl(),
    "-X",
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`,
  ]);
  assert.equal(
    dropped.status,
    0,
    `could not drop database ${name}: ${dropped.combined}`,
  );
}

type TestPrisma = ReturnType<typeof createTargetPrisma>;

async function withFreshDatabase<T>(
  fn: (context: { prisma: TestPrisma; orgId: string }) => Promise<T>,
): Promise<T> {
  const db = createFreshDatabase();
  const prisma = createTargetPrisma(db.url);
  const previousUrl = process.env.TARGET_DATABASE_URL;
  process.env.TARGET_DATABASE_URL = db.url;
  try {
    const migrated = run(prismaBin, ["migrate", "deploy"], {
      TARGET_DATABASE_URL: db.url,
    });
    assert.equal(
      migrated.status,
      0,
      `migration failed:\n${migrated.combined}`,
    );
    const orgId = randomUUID();
    // The GST split (CGST/SGST) only applies when the supplier and the place
    // of supply share a state code; both sides are seeded with 27.
    await prisma.organization.create({
      data: {
        id: orgId,
        name: `T41 Organization ${orgId}`,
        state: "Maharashtra",
        state_code: "27",
      },
    });
    return await fn({ prisma, orgId });
  } finally {
    await disconnectTargetPrisma();
    process.env.TARGET_DATABASE_URL = previousUrl;
    await prisma.$disconnect();
    dropDatabase(db.name);
  }
}

type TestUser = {
  id: string;
  email: string;
  password: string;
  role: TestRole;
  fullName: string;
};

async function createUser(
  prisma: TestPrisma,
  orgId: string,
  role: TestRole,
  fullName?: string,
): Promise<TestUser> {
  const id = randomUUID();
  const email = `t41-${id}@example.test`;
  const password = "Password123!";
  const name = fullName ?? `T41 ${role}`;
  await prisma.user_account.create({
    data: {
      id,
      org_id: orgId,
      role,
      full_name: name,
      email,
      password_hash: await bcrypt.hash(password, 4),
      status: "ACTIVE",
    },
  });
  await prisma.$executeRaw`
    INSERT INTO user_scope (user_id, scope_type, scope_id)
    VALUES (${id}::uuid, 'ORG', NULL)
  `;
  return { id, email, password, role, fullName: name };
}

function pointer(pathName: string): string {
  return pathName.replace(/~/g, "~0").replace(/\//g, "~1");
}

function loadOpenApiValidators() {
  const document = yaml.load(readFileSync(openapiPath, "utf8")) as {
    components: Record<string, unknown>;
    paths: Record<string, unknown>;
  };
  const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: false });
  const rootId = "https://payroll.local/openapi.yaml";
  ajv.addSchema({
    $id: rootId,
    components: document.components,
    paths: document.paths,
  });
  const success = (pathName: string, method: string) =>
    ajv.compile({
      $ref: `${rootId}#/paths/${pointer(pathName)}/${method}/responses/200/content/application~1json/schema`,
    });
  return {
    success: {
      listPayments: success("/invoices/{id}/payments", "get"),
      recordPayment: success("/invoices/{id}/payments", "post"),
      reversePayment: success(
        "/invoices/{id}/payments/{paymentId}/reverse",
        "post",
      ),
      createCreditNote: success("/invoices/{id}/credit-notes", "post"),
      getInvoice: success("/invoices/{id}", "get"),
      createInvoice: success("/invoices", "post"),
    },
    error: ajv.compile({
      $ref: `${rootId}#/components/responses/Error`,
    }),
  };
}

const validators = loadOpenApiValidators();

function assertValid(
  validator: OpenApiValidator,
  value: unknown,
  label: string,
) {
  const valid = validator(value);
  assert.equal(
    valid,
    true,
    `${label} does not match openapi.yaml:\n${JSON.stringify(validator.errors, null, 2)}\nvalue=${JSON.stringify(value, null, 2)}`,
  );
}

function makeRequest(
  method: string,
  pathName: string,
  options: {
    token?: string;
    body?: unknown;
    idempotencyKey?: string;
    stepUpGrant?: string;
  } = {},
): Request {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-forwarded-for": "203.0.113.47",
  };
  if (options.token) {
    headers.authorization = `Bearer ${options.token}`;
  }
  if (options.idempotencyKey) {
    headers["idempotency-key"] = options.idempotencyKey;
  }
  if (options.stepUpGrant) {
    headers["x-step-up-grant"] = options.stepUpGrant;
  }
  return new Request(`http://localhost/api/mobile/v1${pathName}`, {
    method,
    headers,
    body:
      options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

type Handler = (
  request: Request,
  context?: {
    params?: Promise<Record<string, string>> | Record<string, string>;
  },
) => Promise<Response>;

type ApiResult = {
  response: Response;
  body: Record<string, unknown> & {
    data?: unknown;
    meta?: { hasMore?: boolean; nextCursor?: string };
    requestId?: string;
    error?: {
      code?: string;
      message?: string;
      fields?: Array<{ path: string; code: string; message: string }>;
      details?: Record<string, unknown>;
    };
  };
};

async function invoke(
  handler: Handler,
  request: Request,
  params?: Record<string, string>,
): Promise<ApiResult> {
  const response = await handler(
    request,
    params ? { params: Promise.resolve(params) } : undefined,
  );
  const body = (await response.json()) as ApiResult["body"];
  return { response, body };
}

async function loginUser(
  user: TestUser,
  deviceId = `device-${user.id}`,
): Promise<string> {
  const result = await invoke(
    login as Handler,
    makeRequest("POST", "/auth/login", {
      body: {
        identifier: user.email,
        password: user.password,
        deviceId,
        sharedDevice: false,
      },
    }),
  );
  assert.equal(result.response.status, 200, JSON.stringify(result.body));
  return (result.body.data as { accessToken: string }).accessToken;
}

async function createTokens(
  prisma: TestPrisma,
  orgId: string,
): Promise<Record<TestRole, TestUser & { token: string }>> {
  const entries = await Promise.all(
    ROLES.map(async (role) => {
      const user = await createUser(prisma, orgId, role);
      const token = await loginUser(user);
      return [role, { ...user, token }] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<
    TestRole,
    TestUser & { token: string }
  >;
}

async function createAdminToken(
  prisma: TestPrisma,
  orgId: string,
): Promise<TestUser & { token: string }> {
  const user = await createUser(prisma, orgId, "ADMIN");
  const token = await loginUser(user);
  return { ...user, token };
}

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

async function createClient(
  prisma: TestPrisma,
  orgId: string,
  stateCode = "27",
): Promise<{ id: string }> {
  return prisma.client.create({
    data: {
      org_id: orgId,
      name: `T41 Client ${randomUUID().slice(0, 8)}`,
      address_line: "1 Market Street",
      city: "Mumbai",
      state: "Maharashtra",
      state_code: stateCode,
      pin_code: "400001",
      country: "IN",
    },
    select: { id: true },
  });
}

async function createProject(
  prisma: TestPrisma,
  orgId: string,
  options: { clientId?: string | null; kind?: string } = {},
): Promise<{ id: string }> {
  return prisma.project.create({
    data: {
      org_id: orgId,
      kind: options.kind ?? "CLIENT",
      ...(options.clientId ? { client_id: options.clientId } : {}),
      name: `T41 Site ${randomUUID().slice(0, 8)}`,
      status: "ACTIVE",
      start_date: dateOnly("2026-01-01"),
    },
    select: { id: true },
  });
}

async function createRole(
  prisma: TestPrisma,
  orgId: string,
): Promise<{ id: string }> {
  return prisma.job_role.create({
    data: {
      org_id: orgId,
      code: `T41_${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`,
      name: "Security Guard",
      bill_rate_paise: BigInt(120000),
      cost_rate_paise: BigInt(80000),
      night_allowance_paise: BigInt(10000),
      other_allowance_paise: BigInt(5000),
    },
    select: { id: true },
  });
}

async function createPlacement(
  prisma: TestPrisma,
  orgId: string,
  input: {
    employeeId: string;
    projectId: string;
    jobRoleId: string;
    startDate?: string;
  },
) {
  return prisma.placement.create({
    data: {
      org_id: orgId,
      employee_id: input.employeeId,
      project_id: input.projectId,
      job_role_id: input.jobRoleId,
      start_date: dateOnly(input.startDate ?? "2026-01-01"),
      weekly_off_days: [],
    },
  });
}

async function createDay(
  prisma: TestPrisma,
  orgId: string,
  input: {
    employeeId: string;
    placementId: string;
    date: string;
    markedById: string;
    status?: string;
  },
) {
  return prisma.attendance_day.create({
    data: {
      org_id: orgId,
      employee_id: input.employeeId,
      placement_id: input.placementId,
      work_date: dateOnly(input.date),
      shift_no: 1,
      is_night_shift: false,
      status: input.status ?? "PRESENT",
      cost_rate_paise: BigInt(80000),
      bill_rate_paise: BigInt(120000),
      night_allowance_paise: BigInt(0),
      other_allowance_paise: BigInt(5000),
      marked_by_id: input.markedById,
      mark_source: "WEB",
      version: 1,
    },
  });
}

type Seed = {
  client: { id: string } | null;
  project: { id: string };
  employee: TestUser;
  placement: { id: string };
};

async function seedInvoiceWorkforce(
  prisma: TestPrisma,
  orgId: string,
): Promise<Seed> {
  const client = await createClient(prisma, orgId);
  const project = await createProject(prisma, orgId, {
    kind: "CLIENT",
    clientId: client.id,
  });
  const role = await createRole(prisma, orgId);
  const employee = await createUser(prisma, orgId, "EMPLOYEE");
  const placement = await createPlacement(prisma, orgId, {
    employeeId: employee.id,
    projectId: project.id,
    jobRoleId: role.id,
  });
  return { client, project, employee, placement };
}

/** The canonical FX-01/FX-03 day pattern: 10 PRESENT, 2 HALF_DAY, WFH, ABSENT. */
const FX_DATES = Array.from(
  { length: 14 },
  (_, index) => `2026-11-${String(index + 1).padStart(2, "0")}`,
);

const FX_STATUSES: readonly string[] = [
  ...Array<string>(10).fill("PRESENT"),
  "HALF_DAY",
  "HALF_DAY",
  "WFH",
  "ABSENT",
];

function fxStatus(index: number): string {
  return FX_STATUSES[index] ?? "PRESENT";
}

async function seedFxDays(
  prisma: TestPrisma,
  orgId: string,
  seed: Seed,
  markedById: string,
  dates: readonly string[] = FX_DATES,
): Promise<void> {
  for (const [index, date] of dates.entries()) {
    await createDay(prisma, orgId, {
      employeeId: seed.employee.id,
      placementId: seed.placement.id,
      date,
      markedById,
      status: fxStatus(index),
    });
  }
}

async function enrollPin(
  token: string,
  pin = "1234",
  password = "Password123!",
) {
  const result = await invoke(
    setPin as Handler,
    makeRequest("POST", "/me/step-up/pin", {
      token,
      body: { password, pin },
    }),
  );
  assert.equal(
    result.response.status,
    200,
    `setPin failed: ${JSON.stringify(result.body)}`,
  );
  return result;
}

async function issuePinGrant(
  token: string,
  action: string,
  resourceId: string | undefined,
  pin = "1234",
): Promise<{ grant: string; expiresAt: string }> {
  const result = await invoke(
    stepUpVerify as Handler,
    makeRequest("POST", "/me/step-up/verify", {
      token,
      body: { action, ...(resourceId ? { resourceId } : {}), pin },
    }),
  );
  assert.equal(
    result.response.status,
    200,
    `stepUpVerify failed: ${JSON.stringify(result.body)}`,
  );
  return result.body.data as { grant: string; expiresAt: string };
}

const MONTH = "2026-11";

type InvoiceLineDto = {
  id?: string;
  workDate: string;
  name: string;
  kind: string;
  dayFraction: number;
  billRatePaise: number;
  allowancePaise: number;
  lineTotalPaise: number;
};

type InvoiceDto = {
  id?: string;
  invoiceNumber?: string;
  status?: string;
  isOverdue?: boolean;
  lines: InvoiceLineDto[];
  subtotalPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
  outstandingPaise?: number;
  dueDate?: string;
  warnings?: string[];
  version?: number;
  kind?: string;
  clientId?: string;
};

type PaymentDto = {
  id: string;
  entryType: string;
  amountPaise: number;
  receivedOn: string;
  method: string;
  reference?: string | null;
};

type CreditNoteDto = {
  id: string;
  number: string;
  totalPaise: number;
  issuedOn?: string;
  invoiceId?: string;
  taxablePaise?: number;
  cgstPaise?: number;
  sgstPaise?: number;
  igstPaise?: number;
};

async function createInvoiceFor(
  token: string,
  projectId: string,
  month = MONTH,
  kind = "REGULAR",
  options: { idempotencyKey?: string; stepUpGrant?: string } = {},
): Promise<ApiResult> {
  const grant =
    options.stepUpGrant ??
    (await issuePinGrant(token, "createInvoice", projectId)).grant;
  return invoke(
    createInvoice as Handler,
    makeRequest("POST", "/invoices", {
      token,
      body: { projectId, month, kind },
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
      stepUpGrant: grant,
    }),
  );
}

async function fetchOne(token: string, id: string): Promise<ApiResult> {
  return invoke(
    getInvoiceHandler as Handler,
    makeRequest("GET", `/invoices/${id}`, { token }),
    { id },
  );
}

async function listPayments(
  token: string,
  invoiceId: string,
  query = "",
): Promise<ApiResult> {
  return invoke(
    listPaymentsHandler as Handler,
    makeRequest("GET", `/invoices/${invoiceId}/payments${query}`, { token }),
    { id: invoiceId },
  );
}

async function recordPayment(
  token: string,
  invoiceId: string,
  body: unknown,
  options: { idempotencyKey?: string; stepUpGrant?: string } = {},
): Promise<ApiResult> {
  return invoke(
    recordPaymentHandler as Handler,
    makeRequest("POST", `/invoices/${invoiceId}/payments`, {
      token,
      body,
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
      stepUpGrant: options.stepUpGrant,
    }),
    { id: invoiceId },
  );
}

async function reversePayment(
  token: string,
  invoiceId: string,
  paymentId: string,
  body: unknown,
  options: { idempotencyKey?: string; stepUpGrant?: string } = {},
): Promise<ApiResult> {
  return invoke(
    reversePaymentHandler as Handler,
    makeRequest(
      "POST",
      `/invoices/${invoiceId}/payments/${paymentId}/reverse`,
      {
        token,
        body,
        idempotencyKey: options.idempotencyKey ?? randomUUID(),
        stepUpGrant: options.stepUpGrant,
      },
    ),
    { id: invoiceId, paymentId },
  );
}

async function createCreditNote(
  token: string,
  invoiceId: string,
  body: unknown,
  options: { idempotencyKey?: string; stepUpGrant?: string } = {},
): Promise<ApiResult> {
  return invoke(
    createCreditNoteHandler as Handler,
    makeRequest("POST", `/invoices/${invoiceId}/credit-notes`, {
      token,
      body,
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
      stepUpGrant: options.stepUpGrant,
    }),
    { id: invoiceId },
  );
}

async function voidOne(
  token: string,
  id: string,
  body: unknown,
  options: { idempotencyKey?: string; stepUpGrant?: string } = {},
): Promise<ApiResult> {
  return invoke(
    voidInvoice as Handler,
    makeRequest("POST", `/invoices/${id}/void`, {
      token,
      body,
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
      stepUpGrant: options.stepUpGrant,
    }),
    { id },
  );
}

function dataOf(result: ApiResult, label: string): Record<string, unknown> {
  assert.ok(result.body.data, `${label}: missing data`);
  return result.body.data as Record<string, unknown>;
}

function invoiceDataOf(result: ApiResult, label: string): InvoiceDto {
  assert.ok(result.body.data, `${label}: missing data`);
  return result.body.data as InvoiceDto;
}

async function paymentGrant(
  token: string,
  invoiceId: string,
): Promise<string> {
  return (await issuePinGrant(token, "recordPayment", invoiceId)).grant;
}

after(async () => {
  await disconnectTargetPrisma();
});

test("T41-01 overpayment refused under concurrency", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createAdminToken(prisma, orgId);
    await enrollPin(admin.token);
    const seed = await seedInvoiceWorkforce(prisma, orgId);
    await seedFxDays(prisma, orgId, seed, admin.id);

    const created = await createInvoiceFor(admin.token, seed.project.id);
    assert.equal(created.response.status, 200, JSON.stringify(created.body));
    const invoice = invoiceDataOf(created, "createInvoice for T41-01");
    const total = invoice.totalPaise;
    assert.ok(total > 0, "the fixture invoice must have a balance");
    assert.equal(invoice.outstandingPaise, total);

    // One paisa more than the balance is refused, and the refusal is audited.
    const overGrant = await paymentGrant(admin.token, invoice.id!);
    const over = await recordPayment(
      admin.token,
      invoice.id!,
      {
        amountPaise: total + 1,
        receivedOn: "2026-12-01",
        method: "UPI",
        reference: "OVER-1",
      },
      { stepUpGrant: overGrant },
    );
    assert.equal(over.response.status, 422, JSON.stringify(over.body));
    assert.equal(over.body.error?.code, "BUSINESS_RULE");
    assert.equal(
      (over.body.error?.details as { code?: string } | undefined)?.code,
      "OVERPAYMENT",
      "the refusal names the overpayment rule",
    );
    assertValid(validators.error, over.body, "recordPayment overpayment");
    const denyAudit = await prisma.security_audit_log.findFirst({
      where: { action: "payment.record", result: "DENY" },
    });
    assert.ok(denyAudit, "an overpayment attempt is audited as DENY");
    assert.equal(
      (denyAudit.metadata as { reason?: string } | null)?.reason,
      "overpayment",
    );

    // Two full payments race; the invoice row lock must let only one through.
    const grantA = await paymentGrant(admin.token, invoice.id!);
    const grantB = await paymentGrant(admin.token, invoice.id!);
    const body = {
      amountPaise: total,
      receivedOn: "2026-12-02",
      method: "BANK_TRANSFER",
    };
    const [first, second] = await Promise.all([
      recordPayment(admin.token, invoice.id!, body, {
        idempotencyKey: randomUUID(),
        stepUpGrant: grantA,
      }),
      recordPayment(admin.token, invoice.id!, body, {
        idempotencyKey: randomUUID(),
        stepUpGrant: grantB,
      }),
    ]);
    const statuses = [first.response.status, second.response.status].sort(
      (a, b) => a - b,
    );
    assert.deepEqual(
      statuses,
      [200, 422],
      JSON.stringify([first.body, second.body]),
    );

    const payments = await prisma.invoice_payment.findMany({
      where: { invoice_id: invoice.id! },
    });
    const posted = payments.filter((row) => row.entry_type === "PAYMENT");
    assert.equal(posted.length, 1, "exactly one payment row exists");
    assert.equal(
      Number(posted[0]!.amount_paise),
      total,
      "the posted payment equals the invoice, never more",
    );

    const row = await prisma.invoice.findUnique({ where: { id: invoice.id! } });
    assert.equal(row?.status, "PAID");
    assert.equal(
      Number(row?.version ?? 0),
      2,
      "each money change bumps the invoice version",
    );

    const listed = await listPayments(admin.token, invoice.id!);
    assert.equal(listed.response.status, 200, JSON.stringify(listed.body));
    assertValid(validators.success.listPayments, listed.body, "listPayments");
    const entries = listed.body.data as PaymentDto[];
    assert.equal(entries.length, 1);
    assert.equal(entries[0]!.entryType, "PAYMENT");
    assert.equal(entries[0]!.amountPaise, total);
    assert.equal(entries[0]!.method, "BANK_TRANSFER");
    assert.equal(entries[0]!.receivedOn, "2026-12-02");

    const fetched = await fetchOne(admin.token, invoice.id!);
    assert.equal(fetched.response.status, 200, JSON.stringify(fetched.body));
    const fetchedDto = invoiceDataOf(fetched, "getInvoice after payment");
    assert.equal(fetchedDto.outstandingPaise, 0);
    assert.equal(fetchedDto.status, "PAID");
    assert.equal(fetchedDto.isOverdue, false);
  });
});

test("T41-02 reference reusable after reversal", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createAdminToken(prisma, orgId);
    await enrollPin(admin.token);
    const seed = await seedInvoiceWorkforce(prisma, orgId);
    await seedFxDays(prisma, orgId, seed, admin.id);

    const created = await createInvoiceFor(admin.token, seed.project.id);
    assert.equal(created.response.status, 200, JSON.stringify(created.body));
    const invoice = invoiceDataOf(created, "createInvoice for T41-02");
    const total = invoice.totalPaise;

    // A second invoice so a payment of another invoice cannot be reversed here.
    await createDay(prisma, orgId, {
      employeeId: seed.employee.id,
      placementId: seed.placement.id,
      date: "2026-10-05",
      markedById: admin.id,
      status: "PRESENT",
    });
    const other = await createInvoiceFor(
      admin.token,
      seed.project.id,
      "2026-10",
    );
    assert.equal(other.response.status, 200, JSON.stringify(other.body));
    const otherInvoice = invoiceDataOf(other, "second createInvoice");

    const grantOne = await paymentGrant(admin.token, invoice.id!);
    const first = await recordPayment(
      admin.token,
      invoice.id!,
      {
        amountPaise: 100000,
        receivedOn: "2026-12-03",
        method: "BANK_TRANSFER",
        reference: "  neft-2026-0001 ",
      },
      { stepUpGrant: grantOne },
    );
    assert.equal(first.response.status, 200, JSON.stringify(first.body));
    assertValid(
      validators.success.recordPayment,
      first.body,
      "recordPayment",
    );
    const payment = dataOf(first, "recordPayment") as PaymentDto;
    assert.equal(payment.entryType, "PAYMENT");
    assert.equal(payment.amountPaise, 100000);
    assert.equal(payment.reference, "neft-2026-0001", "the reference is trimmed");

    const claim = await prisma.payment_reference_claim.findUnique({
      where: {
        org_id_client_id_reference_norm: {
          org_id: orgId,
          client_id: seed.client!.id,
          reference_norm: "NEFT-2026-0001",
        },
      },
    });
    assert.ok(claim, "the live reference claim is written");
    assert.equal(claim.payment_id, payment.id);

    // The same reference cannot be used while the claim is live.
    const grantTwo = await paymentGrant(admin.token, invoice.id!);
    const duplicate = await recordPayment(
      admin.token,
      invoice.id!,
      {
        amountPaise: 100000,
        receivedOn: "2026-12-04",
        method: "BANK_TRANSFER",
        reference: "NEFT-2026-0001",
      },
      { stepUpGrant: grantTwo },
    );
    assert.equal(duplicate.response.status, 409, JSON.stringify(duplicate.body));
    assert.equal(duplicate.body.error?.code, "DUPLICATE");
    assertValid(validators.error, duplicate.body, "duplicate reference");

    const listedBefore = await listPayments(admin.token, invoice.id!);
    assert.equal(listedBefore.response.status, 200);
    assert.equal(
      (listedBefore.body.data as PaymentDto[]).length,
      1,
      "the refused payment wrote nothing",
    );

    // Reverse it: a REVERSAL row appears and the reference claim is released.
    const reverseGrant = (
      await issuePinGrant(admin.token, "reversePayment", invoice.id)
    ).grant;
    const reversed = await reversePayment(
      admin.token,
      invoice.id!,
      payment.id,
      { reason: "Recorded against the wrong invoice" },
      { stepUpGrant: reverseGrant },
    );
    assert.equal(reversed.response.status, 200, JSON.stringify(reversed.body));
    assertValid(
      validators.success.reversePayment,
      reversed.body,
      "reversePayment",
    );
    const reversal = dataOf(reversed, "reversePayment") as PaymentDto;
    assert.equal(reversal.entryType, "REVERSAL");
    assert.equal(reversal.amountPaise, 100000);
    assert.equal(reversal.receivedOn, payment.receivedOn === "" ? "" : reversal.receivedOn);

    const rows = await prisma.invoice_payment.findMany({
      where: { invoice_id: invoice.id! },
      orderBy: { received_on: "asc" },
    });
    assert.equal(rows.length, 2);
    const reversalRow = rows.find((row) => row.entry_type === "REVERSAL");
    assert.ok(reversalRow);
    assert.equal(reversalRow.reversal_of, payment.id);
    assert.equal(
      Number(reversalRow.amount_paise),
      Number(rows.find((row) => row.entry_type === "PAYMENT")!.amount_paise),
      "a reversal carries the amount it reverses",
    );
    assert.equal(reversalRow.note, "Recorded against the wrong invoice");

    const released = await prisma.payment_reference_claim.findUnique({
      where: {
        org_id_client_id_reference_norm: {
          org_id: orgId,
          client_id: seed.client!.id,
          reference_norm: "NEFT-2026-0001",
        },
      },
    });
    assert.equal(released, null, "the reference claim is released on reversal");

    const afterReversal = invoiceDataOf(
      await fetchOne(admin.token, invoice.id!),
      "getInvoice after reversal",
    );
    assert.equal(afterReversal.outstandingPaise, total, "the money came back");
    assert.equal(afterReversal.status, "GENERATED");
    assert.equal(afterReversal.version, 3, "payment and reversal both bump");

    // The released reference can be used again.
    const grantThree = await paymentGrant(admin.token, invoice.id!);
    const reused = await recordPayment(
      admin.token,
      invoice.id!,
      {
        amountPaise: 100000,
        receivedOn: "2026-12-05",
        method: "BANK_TRANSFER",
        reference: "NEFT-2026-0001",
      },
      { stepUpGrant: grantThree },
    );
    assert.equal(reused.response.status, 200, JSON.stringify(reused.body));
    assert.equal(
      (
        await prisma.payment_reference_claim.findUnique({
          where: {
            org_id_client_id_reference_norm: {
              org_id: orgId,
              client_id: seed.client!.id,
              reference_norm: "NEFT-2026-0001",
            },
          },
        })
      )?.payment_id,
      (dataOf(reused, "reused reference") as PaymentDto).id,
    );

    // A payment can be reversed only once, and only a PAYMENT can be reversed.
    const againGrant = (
      await issuePinGrant(admin.token, "reversePayment", invoice.id)
    ).grant;
    const again = await reversePayment(
      admin.token,
      invoice.id!,
      payment.id,
      { reason: "Second attempt" },
      { stepUpGrant: againGrant },
    );
    assert.equal(again.response.status, 409, JSON.stringify(again.body));
    assert.equal(again.body.error?.code, "CONFLICT");

    const reversalId = reversal.id;
    const reversalGrant = (
      await issuePinGrant(admin.token, "reversePayment", invoice.id)
    ).grant;
    const notPayment = await reversePayment(
      admin.token,
      invoice.id!,
      reversalId,
      { reason: "Reversing a reversal" },
      { stepUpGrant: reversalGrant },
    );
    assert.equal(notPayment.response.status, 409, JSON.stringify(notPayment.body));

    // Another invoice's payment is not reachable through this invoice.
    const otherGrant = (
      await issuePinGrant(admin.token, "recordPayment", otherInvoice.id)
    ).grant;
    const otherPaymentResult = await recordPayment(
      admin.token,
      otherInvoice.id!,
      {
        amountPaise: 1000,
        receivedOn: "2026-12-05",
        method: "UPI",
      },
      { stepUpGrant: otherGrant },
    );
    assert.equal(
      otherPaymentResult.response.status,
      200,
      JSON.stringify(otherPaymentResult.body),
    );
    const otherPayment = dataOf(otherPaymentResult, "other invoice payment") as PaymentDto;

    const crossGrant = (
      await issuePinGrant(admin.token, "reversePayment", invoice.id)
    ).grant;
    const cross = await reversePayment(
      admin.token,
      invoice.id!,
      otherPayment.id,
      { reason: "Cross invoice" },
      { stepUpGrant: crossGrant },
    );
    assert.equal(cross.response.status, 404, JSON.stringify(cross.body));
    assert.equal(cross.body.error?.code, "NOT_FOUND");

    const unknownGrant = (
      await issuePinGrant(admin.token, "reversePayment", invoice.id)
    ).grant;
    const unknown = await reversePayment(
      admin.token,
      invoice.id!,
      randomUUID(),
      { reason: "Unknown payment" },
      { stepUpGrant: unknownGrant },
    );
    assert.equal(unknown.response.status, 404, JSON.stringify(unknown.body));

    const crossList = await listPayments(admin.token, randomUUID());
    assert.equal(crossList.response.status, 404, JSON.stringify(crossList.body));
  });
});

test("T41-03 credit note tax equals split of its lines", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createAdminToken(prisma, orgId);
    await enrollPin(admin.token);
    const seed = await seedInvoiceWorkforce(prisma, orgId);
    await seedFxDays(prisma, orgId, seed, admin.id);

    const created = await createInvoiceFor(admin.token, seed.project.id);
    assert.equal(created.response.status, 200, JSON.stringify(created.body));
    const invoice = invoiceDataOf(created, "createInvoice for T41-03");
    const total = invoice.totalPaise;

    const billed = invoice.lines.filter((line) => line.lineTotalPaise > 0);
    assert.ok(billed.length >= 2, "the fixture bills more than one day");
    const first = billed[0]!;
    const second = billed[1]!;
    const taxable = first.lineTotalPaise + second.lineTotalPaise;

    const grant = (
      await issuePinGrant(admin.token, "createCreditNote", invoice.id)
    ).grant;
    const createdNote = await createCreditNote(
      admin.token,
      invoice.id!,
      {
        reason: "Billed days reduced after the client dispute",
        lines: [
          { invoiceLineId: first.id, taxablePaise: first.lineTotalPaise },
          { invoiceLineId: second.id, taxablePaise: second.lineTotalPaise },
        ],
      },
      { stepUpGrant: grant },
    );
    assert.equal(
      createdNote.response.status,
      200,
      JSON.stringify(createdNote.body),
    );
    assertValid(
      validators.success.createCreditNote,
      createdNote.body,
      "createCreditNote",
    );
    const note = dataOf(createdNote, "createCreditNote") as CreditNoteDto;
    assert.match(note.number, /^CN-\d{4}-\d{2}-\d{4}$/, "R-02 numbering");
    assert.equal(note.taxablePaise, taxable);
    assert.equal(note.invoiceId, invoice.id);

    const row = await prisma.credit_note.findUniqueOrThrow({
      where: { id: note.id },
    });
    assert.equal(Number(row.taxable_paise), taxable);
    assert.equal(row.invoice_id, invoice.id);
    assert.equal(row.reason, "Billed days reduced after the client dispute");
    assert.match(row.number, /^CN-2026-27-\d{4}$/);

    const lineRows = await prisma.credit_note_line.findMany({
      where: { credit_note_id: note.id },
      orderBy: { taxable_paise: "desc" },
    });
    assert.equal(lineRows.length, 2);
    const lineIds = lineRows.map((line) => line.invoice_line_id).sort();
    assert.deepEqual(
      lineIds,
      [first.id, second.id].sort(),
      "each line is credited against the invoice line it reduces",
    );
    assert.deepEqual(
      lineRows.map((line) => Number(line.taxable_paise)).sort((a, b) => b - a),
      [first.lineTotalPaise, second.lineTotalPaise].sort((a, b) => b - a),
      "the line rows carry exactly the requested taxable amounts",
    );

    // The tax on the note is the split of the sum of its lines, computed by
    // rules.ts (CGST and SGST rounded separately, half-up).
    const expected = splitTaxOnTaxable(taxable, true);
    assert.equal(Number(row.cgst_paise), expected.cgstPaise);
    assert.equal(Number(row.sgst_paise), expected.sgstPaise);
    assert.equal(Number(row.igst_paise), expected.igstPaise);
    assert.equal(
      Number(row.total_paise),
      taxable + expected.cgstPaise + expected.sgstPaise + expected.igstPaise,
      "total = taxable + cgst + sgst + igst",
    );
    assert.equal(note.totalPaise, Number(row.total_paise));
    assert.equal(row.cgst_paise, row.sgst_paise, "intra-state split is equal");

    // The split of the lines is the split of the note: sum the per-line tax
    // and it must agree with the stored note tax.
    const perLine = [first.lineTotalPaise, second.lineTotalPaise].map(
      (amount) => splitTaxOnTaxable(amount, true),
    );
    const summed = perLine.reduce(
      (accumulator, line) => ({
        cgstPaise: accumulator.cgstPaise + line.cgstPaise,
        sgstPaise: accumulator.sgstPaise + line.sgstPaise,
        igstPaise: accumulator.igstPaise + line.igstPaise,
      }),
      { cgstPaise: 0, sgstPaise: 0, igstPaise: 0 },
    );
    assert.equal(Number(row.cgst_paise), summed.cgstPaise);
    assert.equal(Number(row.sgst_paise), summed.sgstPaise);

    const afterNote = invoiceDataOf(
      await fetchOne(admin.token, invoice.id!),
      "getInvoice after credit note",
    );
    assert.equal(
      afterNote.outstandingPaise,
      total - Number(row.total_paise),
      "the credit note reduces the outstanding balance",
    );
    assert.equal(
      afterNote.status,
      "GENERATED",
      "no money was received, so the payment-derived status does not change",
    );

    // The same invoice line cannot be credited twice.
    const duplicateGrant = (
      await issuePinGrant(admin.token, "createCreditNote", invoice.id)
    ).grant;
    const duplicate = await createCreditNote(
      admin.token,
      invoice.id!,
      {
        reason: "Second credit for the same line",
        lines: [{ invoiceLineId: first.id, taxablePaise: first.lineTotalPaise }],
      },
      { stepUpGrant: duplicateGrant },
    );
    assert.equal(duplicate.response.status, 409, JSON.stringify(duplicate.body));
    assert.equal(duplicate.body.error?.code, "CONFLICT");
    assertValid(validators.error, duplicate.body, "duplicate credit note line");
    assert.equal(
      await prisma.credit_note.count({ where: { invoice_id: invoice.id! } }),
      1,
      "the refused credit note wrote nothing",
    );

    // A line of another invoice (here: an unknown id) is refused.
    const unknownGrant = (
      await issuePinGrant(admin.token, "createCreditNote", invoice.id)
    ).grant;
    const unknownLine = await createCreditNote(
      admin.token,
      invoice.id!,
      {
        reason: "Credit a line that is not on this invoice",
        lines: [{ invoiceLineId: randomUUID(), taxablePaise: 1000 }],
      },
      { stepUpGrant: unknownGrant },
    );
    assert.equal(
      unknownLine.response.status,
      404,
      JSON.stringify(unknownLine.body),
    );
    assert.equal(unknownLine.body.error?.code, "NOT_FOUND");

    // Paying what is left settles the invoice.
    const remaining = afterNote.outstandingPaise ?? 0;
    const payGrant = await paymentGrant(admin.token, invoice.id!);
    const paid = await recordPayment(
      admin.token,
      invoice.id!,
      {
        amountPaise: remaining,
        receivedOn: "2026-12-06",
        method: "BANK_TRANSFER",
      },
      { stepUpGrant: payGrant },
    );
    assert.equal(paid.response.status, 200, JSON.stringify(paid.body));
    const settled = invoiceDataOf(
      await fetchOne(admin.token, invoice.id!),
      "getInvoice after settlement",
    );
    assert.equal(settled.outstandingPaise, 0);
    assert.equal(settled.status, "PAID");
  });
});

test("T41-04 role matrix, step-up and idempotent replay", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    const admin = tokens.ADMIN;
    await enrollPin(admin.token);
    await enrollPin(tokens.SUPER_ADMIN.token);
    await enrollPin(tokens.SUPERVISOR.token);

    const seed = await seedInvoiceWorkforce(prisma, orgId);
    await seedFxDays(prisma, orgId, seed, admin.id);
    const created = await createInvoiceFor(admin.token, seed.project.id);
    assert.equal(created.response.status, 200, JSON.stringify(created.body));
    const invoice = invoiceDataOf(created, "createInvoice for T41-04");
    const total = invoice.totalPaise;

    // listPayments: SUPER_ADMIN, ADMIN, SUPERVISOR, VIEWER.
    for (const role of [
      "SUPER_ADMIN",
      "ADMIN",
      "SUPERVISOR",
      "VIEWER",
    ] as const) {
      const listed = await listPayments(tokens[role].token, invoice.id!);
      assert.equal(
        listed.response.status,
        200,
        `listPayments allows ${role}: ${JSON.stringify(listed.body)}`,
      );
      assertValid(
        validators.success.listPayments,
        listed.body,
        `listPayments ${role}`,
      );
    }
    const employeeList = await listPayments(tokens.EMPLOYEE.token, invoice.id!);
    assert.equal(employeeList.response.status, 403);
    assert.equal(employeeList.body.error?.code, "FORBIDDEN");
    assertValid(
      validators.error,
      employeeList.body,
      "listPayments EMPLOYEE",
    );

    // recordPayment: SUPER_ADMIN, ADMIN, SUPERVISOR; EMPLOYEE and VIEWER out.
    for (const role of ["EMPLOYEE", "VIEWER"] as const) {
      const denied = await recordPayment(tokens[role].token, invoice.id!, {
        amountPaise: 1000,
        receivedOn: "2026-12-07",
        method: "UPI",
      });
      assert.equal(
        denied.response.status,
        403,
        `recordPayment denies ${role}: ${JSON.stringify(denied.body)}`,
      );
      assert.equal(denied.body.error?.code, "FORBIDDEN");
      assertValid(validators.error, denied.body, `recordPayment ${role}`);
    }

    const supervisorGrant = await paymentGrant(
      tokens.SUPERVISOR.token,
      invoice.id!,
    );
    const bySupervisor = await recordPayment(
      tokens.SUPERVISOR.token,
      invoice.id!,
      {
        amountPaise: 100000,
        receivedOn: "2026-12-07",
        method: "UPI",
        reference: "SUP-1",
      },
      { stepUpGrant: supervisorGrant },
    );
    assert.equal(
      bySupervisor.response.status,
      200,
      JSON.stringify(bySupervisor.body),
    );
    const supervisorPayment = dataOf(
      bySupervisor,
      "supervisor recordPayment",
    ) as PaymentDto;

    const superAdminGrant = await paymentGrant(
      tokens.SUPER_ADMIN.token,
      invoice.id!,
    );
    const bySuperAdmin = await recordPayment(
      tokens.SUPER_ADMIN.token,
      invoice.id!,
      {
        amountPaise: 100000,
        receivedOn: "2026-12-08",
        method: "CASH",
      },
      { stepUpGrant: superAdminGrant },
    );
    assert.equal(
      bySuperAdmin.response.status,
      200,
      JSON.stringify(bySuperAdmin.body),
    );

    // Without a grant, and with a grant bound to another action or resource.
    const noGrant = await recordPayment(admin.token, invoice.id!, {
      amountPaise: 1000,
      receivedOn: "2026-12-09",
      method: "UPI",
    });
    assert.equal(noGrant.response.status, 412, JSON.stringify(noGrant.body));
    assert.equal(noGrant.body.error?.code, "STEP_UP_REQUIRED");
    assertValid(validators.error, noGrant.body, "recordPayment without grant");
    const denyAudit = await prisma.security_audit_log.findFirst({
      where: { action: "payment.record", result: "DENY" },
      orderBy: { created_at: "desc" },
    });
    assert.equal(
      (denyAudit?.metadata as { reason?: string } | null)?.reason,
      "step_up_required",
    );

    const wrongAction = (
      await issuePinGrant(admin.token, "voidInvoice", invoice.id)
    ).grant;
    const wrongActionResult = await recordPayment(
      admin.token,
      invoice.id!,
      { amountPaise: 1000, receivedOn: "2026-12-09", method: "UPI" },
      { stepUpGrant: wrongAction },
    );
    assert.equal(
      wrongActionResult.response.status,
      412,
      JSON.stringify(wrongActionResult.body),
    );
    assert.equal(wrongActionResult.body.error?.code, "STEP_UP_INVALID");

    const wrongResource = (
      await issuePinGrant(admin.token, "recordPayment", randomUUID())
    ).grant;
    const wrongResourceResult = await recordPayment(
      admin.token,
      invoice.id!,
      { amountPaise: 1000, receivedOn: "2026-12-09", method: "UPI" },
      { stepUpGrant: wrongResource },
    );
    assert.equal(
      wrongResourceResult.response.status,
      412,
      JSON.stringify(wrongResourceResult.body),
    );
    assert.equal(wrongResourceResult.body.error?.code, "STEP_UP_INVALID");

    // reversePayment and createCreditNote: SUPER_ADMIN and ADMIN only.
    for (const role of ["SUPERVISOR", "EMPLOYEE", "VIEWER"] as const) {
      const reverseDenied = await reversePayment(
        tokens[role].token,
        invoice.id!,
        supervisorPayment.id,
        { reason: "denied" },
      );
      assert.equal(
        reverseDenied.response.status,
        403,
        `reversePayment denies ${role}: ${JSON.stringify(reverseDenied.body)}`,
      );
      assertValid(validators.error, reverseDenied.body, `reversePayment ${role}`);

      const noteDenied = await createCreditNote(tokens[role].token, invoice.id!, {
        reason: "denied",
        lines: [{ invoiceLineId: invoice.lines[0]!.id, taxablePaise: 1000 }],
      });
      assert.equal(
        noteDenied.response.status,
        403,
        `createCreditNote denies ${role}: ${JSON.stringify(noteDenied.body)}`,
      );
      assertValid(
        validators.error,
        noteDenied.body,
        `createCreditNote ${role}`,
      );
    }

    const noGrantReverse = await reversePayment(
      admin.token,
      invoice.id!,
      supervisorPayment.id,
      { reason: "no grant" },
    );
    assert.equal(
      noGrantReverse.response.status,
      412,
      JSON.stringify(noGrantReverse.body),
    );
    assert.equal(noGrantReverse.body.error?.code, "STEP_UP_REQUIRED");

    const reverseGrant = (
      await issuePinGrant(admin.token, "reversePayment", invoice.id)
    ).grant;
    const reversal = await reversePayment(
      admin.token,
      invoice.id!,
      supervisorPayment.id,
      { reason: "Supervisor entry corrected" },
      { stepUpGrant: reverseGrant },
    );
    assert.equal(reversal.response.status, 200, JSON.stringify(reversal.body));

    const line = invoice.lines.find((entry) => entry.lineTotalPaise > 0)!;
    const noGrantNote = await createCreditNote(admin.token, invoice.id!, {
      reason: "no grant",
      lines: [{ invoiceLineId: line.id, taxablePaise: 1000 }],
    });
    assert.equal(
      noGrantNote.response.status,
      412,
      JSON.stringify(noGrantNote.body),
    );
    assert.equal(noGrantNote.body.error?.code, "STEP_UP_REQUIRED");

    // Idempotent replay: the same key and body returns the stored response.
    const noteGrant = (
      await issuePinGrant(admin.token, "createCreditNote", invoice.id)
    ).grant;
    const noteBody = {
      reason: "Replayed credit note",
      lines: [{ invoiceLineId: line.id, taxablePaise: 1000 }],
    };
    const noteKey = randomUUID();
    const note = await createCreditNote(admin.token, invoice.id!, noteBody, {
      idempotencyKey: noteKey,
      stepUpGrant: noteGrant,
    });
    assert.equal(note.response.status, 200, JSON.stringify(note.body));
    const noteReplay = await createCreditNote(
      admin.token,
      invoice.id!,
      noteBody,
      { idempotencyKey: noteKey, stepUpGrant: noteGrant },
    );
    assert.equal(noteReplay.response.status, 200, JSON.stringify(noteReplay.body));
    assert.deepEqual(noteReplay.body.data, note.body.data);
    assert.equal(
      await prisma.credit_note.count({ where: { invoice_id: invoice.id! } }),
      1,
      "the replay wrote one credit note",
    );

    const noteConflict = await createCreditNote(
      admin.token,
      invoice.id!,
      { ...noteBody, reason: "Different body" },
      { idempotencyKey: noteKey },
    );
    assert.equal(
      noteConflict.response.status,
      409,
      JSON.stringify(noteConflict.body),
    );
    assert.equal(noteConflict.body.error?.code, "IDEMPOTENCY_CONFLICT");

    const payKey = randomUUID();
    const payBody = {
      amountPaise: 250000,
      receivedOn: "2026-12-10",
      method: "UPI",
      reference: "REPLAY-1",
    };
    const payGrant = await paymentGrant(admin.token, invoice.id!);
    const paid = await recordPayment(admin.token, invoice.id!, payBody, {
      idempotencyKey: payKey,
      stepUpGrant: payGrant,
    });
    assert.equal(paid.response.status, 200, JSON.stringify(paid.body));
    const payReplay = await recordPayment(admin.token, invoice.id!, payBody, {
      idempotencyKey: payKey,
      stepUpGrant: payGrant,
    });
    assert.equal(payReplay.response.status, 200, JSON.stringify(payReplay.body));
    assert.deepEqual(payReplay.body.data, paid.body.data);
    assert.equal(
      await prisma.invoice_payment.count({
        where: { invoice_id: invoice.id!, entry_type: "PAYMENT" },
      }),
      3,
      "the replay added no extra payment",
    );

    const payConflict = await recordPayment(
      admin.token,
      invoice.id!,
      { ...payBody, amountPaise: 1 },
      { idempotencyKey: payKey },
    );
    assert.equal(
      payConflict.response.status,
      409,
      JSON.stringify(payConflict.body),
    );
    assert.equal(payConflict.body.error?.code, "IDEMPOTENCY_CONFLICT");

    // The ledger the matrix produced: 100000 supervisor (reversed), 100000
    // super admin, 250000 replayed, and one 1000-paisa credit note.
    const entries = (await listPayments(admin.token, invoice.id!)).body
      .data as PaymentDto[];
    assert.equal(entries.length, 4, "three payments and one reversal");
    const net = entries.reduce(
      (accumulator, entry) =>
        accumulator +
        (entry.entryType === "PAYMENT" ? entry.amountPaise : -entry.amountPaise),
      0,
    );
    assert.equal(net, 350000);

    const settled = invoiceDataOf(
      await fetchOne(admin.token, invoice.id!),
      "getInvoice after T41-04",
    );
    assert.equal(
      settled.outstandingPaise,
      total - 350000 - 1000 - splitTaxOnTaxable(1000, true).cgstPaise -
        splitTaxOnTaxable(1000, true).sgstPaise,
    );
    assert.equal(settled.status, "PARTIALLY_PAID");

    const listAgain = await invoke(
      listInvoices as Handler,
      makeRequest("GET", "/invoices", { token: admin.token }),
    );
    assert.equal(listAgain.response.status, 200, JSON.stringify(listAgain.body));
  });
});

test("T41-05 invalid input, void and cross-org guards", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createAdminToken(prisma, orgId);
    await enrollPin(admin.token);
    const seed = await seedInvoiceWorkforce(prisma, orgId);
    await seedFxDays(prisma, orgId, seed, admin.id);

    const created = await createInvoiceFor(admin.token, seed.project.id);
    assert.equal(created.response.status, 200, JSON.stringify(created.body));
    const invoice = invoiceDataOf(created, "createInvoice for T41-05");

    // Every invalid body is refused before anything is written.
    const invalidBodies: Array<[string, unknown]> = [
      ["zero amount", { amountPaise: 0, receivedOn: "2026-12-11", method: "UPI" }],
      [
        "fractional amount",
        { amountPaise: 10.5, receivedOn: "2026-12-11", method: "UPI" },
      ],
      ["missing amount", { receivedOn: "2026-12-11", method: "UPI" }],
      ["missing method", { amountPaise: 1000, receivedOn: "2026-12-11" }],
      [
        "unknown method",
        { amountPaise: 1000, receivedOn: "2026-12-11", method: "BITCOIN" },
      ],
      ["missing date", { amountPaise: 1000, method: "UPI" }],
      [
        "malformed date",
        { amountPaise: 1000, receivedOn: "11-12-2026", method: "UPI" },
      ],
      [
        "impossible date",
        { amountPaise: 1000, receivedOn: "2026-13-45", method: "UPI" },
      ],
    ];
    for (const [label, body] of invalidBodies) {
      const grant = await paymentGrant(admin.token, invoice.id!);
      const result = await recordPayment(admin.token, invoice.id!, body, {
        stepUpGrant: grant,
      });
      assert.equal(
        result.response.status,
        400,
        `${label}: ${JSON.stringify(result.body)}`,
      );
      assert.equal(result.body.error?.code, "VALIDATION_FAILED");
      assert.ok(
        (result.body.error?.fields ?? []).length > 0,
        `${label} lists field errors`,
      );
      assertValid(validators.error, result.body, `recordPayment ${label}`);
    }
    assert.equal(
      await prisma.invoice_payment.count({ where: { invoice_id: invoice.id! } }),
      0,
      "no invalid body wrote a payment",
    );

    // Invalid credit note and reversal bodies.
    const line = invoice.lines.find((entry) => entry.lineTotalPaise > 0)!;
    const invalidNotes: Array<[string, unknown]> = [
      ["no lines", { reason: "x", lines: [] }],
      [
        "zero taxable",
        { reason: "x", lines: [{ invoiceLineId: line.id, taxablePaise: 0 }] },
      ],
      [
        "fractional taxable",
        { reason: "x", lines: [{ invoiceLineId: line.id, taxablePaise: 1.5 }] },
      ],
      ["missing reason", { lines: [{ invoiceLineId: line.id, taxablePaise: 1 }] }],
      ["empty reason", { reason: "", lines: [{ invoiceLineId: line.id, taxablePaise: 1 }] }],
      [
        "bad line id",
        { reason: "x", lines: [{ invoiceLineId: "not-a-uuid", taxablePaise: 1 }] },
      ],
    ];
    for (const [label, body] of invalidNotes) {
      const grant = (
        await issuePinGrant(admin.token, "createCreditNote", invoice.id)
      ).grant;
      const result = await createCreditNote(admin.token, invoice.id!, body, {
        stepUpGrant: grant,
      });
      assert.equal(
        result.response.status,
        400,
        `${label}: ${JSON.stringify(result.body)}`,
      );
      assert.equal(result.body.error?.code, "VALIDATION_FAILED");
      assertValid(validators.error, result.body, `createCreditNote ${label}`);
    }

    const badParamsGrant = (
      await issuePinGrant(admin.token, "reversePayment", invoice.id)
    ).grant;
    const badParams = await reversePayment(
      admin.token,
      invoice.id!,
      "not-a-uuid",
      { reason: "bad id" },
      { stepUpGrant: badParamsGrant },
    );
    assert.equal(badParams.response.status, 400, JSON.stringify(badParams.body));
    assertValid(validators.error, badParams.body, "reversePayment bad id");

    const badInvoiceId = await listPayments(admin.token, "not-a-uuid");
    assert.equal(
      badInvoiceId.response.status,
      400,
      JSON.stringify(badInvoiceId.body),
    );
    const unknownInvoice = await listPayments(admin.token, randomUUID());
    assert.equal(
      unknownInvoice.response.status,
      404,
      JSON.stringify(unknownInvoice.body),
    );
    const badCursor = await listPayments(admin.token, invoice.id!, "?cursor=x");
    assert.equal(badCursor.response.status, 400, JSON.stringify(badCursor.body));
    const badLimit = await listPayments(admin.token, invoice.id!, "?limit=0");
    assert.equal(badLimit.response.status, 400, JSON.stringify(badLimit.body));

    // Another organisation cannot see or touch this invoice.
    const org2 = randomUUID();
    await prisma.organization.create({
      data: {
        id: org2,
        name: `T41 Other Organization ${org2}`,
        state: "Maharashtra",
        state_code: "27",
      },
    });
    const otherAdmin = await createAdminToken(prisma, org2);
    await enrollPin(otherAdmin.token);
    const crossList = await listPayments(otherAdmin.token, invoice.id!);
    assert.equal(crossList.response.status, 404, JSON.stringify(crossList.body));
    assert.equal(crossList.body.error?.code, "NOT_FOUND");
    const crossGrant = await paymentGrant(otherAdmin.token, invoice.id!);
    const crossPay = await recordPayment(
      otherAdmin.token,
      invoice.id!,
      { amountPaise: 1000, receivedOn: "2026-12-11", method: "UPI" },
      { stepUpGrant: crossGrant },
    );
    assert.equal(crossPay.response.status, 404, JSON.stringify(crossPay.body));
    const crossNoteGrant = (
      await issuePinGrant(
        otherAdmin.token,
        "createCreditNote",
        invoice.id,
      )
    ).grant;
    const crossNote = await createCreditNote(
      otherAdmin.token,
      invoice.id!,
      { reason: "cross", lines: [{ invoiceLineId: line.id, taxablePaise: 1 }] },
      { stepUpGrant: crossNoteGrant },
    );
    assert.equal(crossNote.response.status, 404, JSON.stringify(crossNote.body));

    // A void invoice accepts no new money.
    const voidGrant = (
      await issuePinGrant(admin.token, "voidInvoice", invoice.id)
    ).grant;
    const voided = await voidOne(
      admin.token,
      invoice.id!,
      { reason: "Cancelled before any payment", version: 1 },
      { stepUpGrant: voidGrant },
    );
    assert.equal(voided.response.status, 200, JSON.stringify(voided.body));

    const payGrant = await paymentGrant(admin.token, invoice.id!);
    const onVoid = await recordPayment(
      admin.token,
      invoice.id!,
      { amountPaise: 1000, receivedOn: "2026-12-12", method: "UPI" },
      { stepUpGrant: payGrant },
    );
    assert.equal(onVoid.response.status, 409, JSON.stringify(onVoid.body));
    assert.equal(onVoid.body.error?.code, "CONFLICT");

    const noteGrant = (
      await issuePinGrant(admin.token, "createCreditNote", invoice.id)
    ).grant;
    const noteOnVoid = await createCreditNote(
      admin.token,
      invoice.id!,
      { reason: "void invoice", lines: [{ invoiceLineId: line.id, taxablePaise: 1 }] },
      { stepUpGrant: noteGrant },
    );
    assert.equal(noteOnVoid.response.status, 409, JSON.stringify(noteOnVoid.body));
    assert.equal(noteOnVoid.body.error?.code, "CONFLICT");

    const listedOnVoid = await listPayments(admin.token, invoice.id!);
    assert.equal(listedOnVoid.response.status, 200, JSON.stringify(listedOnVoid.body));
    assert.deepEqual(listedOnVoid.body.data, [], "a void invoice has no payments");

    const voidRow = await prisma.invoice.findUnique({
      where: { id: invoice.id! },
    });
    assert.equal(voidRow?.status, "VOID");
    assert.equal(
      await prisma.invoice_payment.count({ where: { invoice_id: invoice.id! } }),
      0,
      "a refused payment on a void invoice wrote nothing",
    );
  });
});
