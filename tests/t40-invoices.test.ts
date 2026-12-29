import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test, { after } from "node:test";

import bcrypt from "bcryptjs";

import { POST as login } from "../src/app/api/mobile/v1/auth/login/route";
import { GET as getInvoice } from "../src/app/api/mobile/v1/invoices/[id]/route";
import { POST as voidInvoice } from "../src/app/api/mobile/v1/invoices/[id]/void/route";
import { GET as previewInvoice } from "../src/app/api/mobile/v1/invoices/preview/route";
import {
  GET as listInvoices,
  POST as createInvoice,
} from "../src/app/api/mobile/v1/invoices/route";
import { POST as setPin } from "../src/app/api/mobile/v1/me/step-up/pin/route";
import { POST as stepUpVerify } from "../src/app/api/mobile/v1/me/step-up/verify/route";
import type { Prisma } from "../src/generated/prisma-target/client";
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
const canonicalPath = path.join(root, "handoff", "fixtures", "canonical.json");

process.env.AUTH_SECRET ??= "t40-test-secret-0123456789abcdef";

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
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T40 tests",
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
  const name = `erp_t40_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
        name: `T40 Organization ${orgId}`,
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
  const email = `t40-${id}@example.test`;
  const password = "Password123!";
  const name = fullName ?? `T40 ${role}`;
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
      previewInvoice: success("/invoices/preview", "get"),
      createInvoice: success("/invoices", "post"),
      listInvoices: success("/invoices", "get"),
      getInvoice: success("/invoices/{id}", "get"),
      voidInvoice: success("/invoices/{id}/void", "post"),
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
      name: `T40 Client ${randomUUID().slice(0, 8)}`,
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
      name: `T40 Site ${randomUUID().slice(0, 8)}`,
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
      code: `T40_${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`,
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
    weeklyOffDays?: number[];
  },
) {
  return prisma.placement.create({
    data: {
      org_id: orgId,
      employee_id: input.employeeId,
      project_id: input.projectId,
      job_role_id: input.jobRoleId,
      start_date: dateOnly(input.startDate ?? "2026-01-01"),
      weekly_off_days: input.weeklyOffDays ?? [],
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
  options: { internal?: boolean } = {},
): Promise<Seed> {
  const client = options.internal
    ? null
    : await createClient(prisma, orgId);
  const project = await createProject(prisma, orgId, {
    kind: options.internal ? "INTERNAL" : "CLIENT",
    clientId: client?.id ?? null,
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

async function setPolicyRules(
  prisma: TestPrisma,
  orgId: string,
  createdBy: string,
  rules: Record<string, unknown>,
  versionNo: number,
  effectiveFrom: string,
): Promise<void> {
  await prisma.policy_config.create({
    data: {
      org_id: orgId,
      project_id: null,
      version_no: versionNo,
      effective_from: dateOnly(effectiveFrom),
      rules: rules as Prisma.InputJsonValue,
      created_by: createdBy,
    },
  });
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
  projectId?: string;
  periodStart?: string;
  periodEnd?: string;
};

async function preview(
  token: string,
  projectId: string,
  month = MONTH,
  kind = "REGULAR",
): Promise<ApiResult> {
  return invoke(
    previewInvoice as Handler,
    makeRequest(
      "GET",
      `/invoices/preview?projectId=${projectId}&month=${month}&kind=${kind}`,
      { token },
    ),
  );
}

async function create(
  token: string,
  body: unknown,
  options: { idempotencyKey?: string; stepUpGrant?: string } = {},
): Promise<ApiResult> {
  return invoke(
    createInvoice as Handler,
    makeRequest("POST", "/invoices", {
      token,
      body,
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
      stepUpGrant: options.stepUpGrant,
    }),
  );
}

async function list(token: string, query = ""): Promise<ApiResult> {
  return invoke(
    listInvoices as Handler,
    makeRequest("GET", `/invoices${query}`, { token }),
  );
}

async function fetchOne(token: string, id: string): Promise<ApiResult> {
  return invoke(
    getInvoice as Handler,
    makeRequest("GET", `/invoices/${id}`, { token }),
    { id },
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

function dataOf(result: ApiResult, label: string): InvoiceDto {
  assert.ok(result.body.data, `${label}: missing data`);
  return result.body.data as InvoiceDto;
}

function lineSum(invoice: InvoiceDto): number {
  return invoice.lines.reduce((sum, line) => sum + line.lineTotalPaise, 0);
}

type CanonicalFixture = {
  status: string;
  cases: Array<{
    id: string;
    title: string;
    input: Record<string, unknown>;
    expected: Record<string, number>;
  }>;
};

const canonical = JSON.parse(
  readFileSync(canonicalPath, "utf8"),
) as CanonicalFixture;

function fixture(id: string): CanonicalFixture["cases"][number] {
  const found = canonical.cases.find((entry) => entry.id === id);
  assert.ok(found, `${id} is present in fixtures/canonical.json`);
  return found;
}

after(async () => {
  await disconnectTargetPrisma();
});

test("T40-01 FX-01 and FX-03 totals", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createAdminToken(prisma, orgId);
    await enrollPin(admin.token);
    const seedA = await seedInvoiceWorkforce(prisma, orgId);
    await seedFxDays(prisma, orgId, seedA, admin.id);

    // FX-01: allowances are billable for this org (OD-03 contract flag).
    await setPolicyRules(
      prisma,
      orgId,
      admin.id,
      { allowancesBillable: true },
      1,
      "2026-01-01",
    );
    const fx1 = fixture("FX-01");

    const previewed = await preview(admin.token, seedA.project.id);
    assert.equal(
      previewed.response.status,
      200,
      JSON.stringify(previewed.body),
    );
    assertValid(
      validators.success.previewInvoice,
      previewed.body,
      "previewInvoice FX-01",
    );
    const previewDto = dataOf(previewed, "previewInvoice FX-01");
    assert.equal(previewDto.subtotalPaise, fx1.expected.invoiceSubtotalPaise);
    assert.equal(previewDto.cgstPaise, fx1.expected.cgstPaise);
    assert.equal(previewDto.sgstPaise, fx1.expected.sgstPaise);
    assert.equal(previewDto.igstPaise, 0, "intra-state uses CGST/SGST");
    assert.equal(previewDto.totalPaise, fx1.expected.invoiceTotalPaise);
    assert.equal(previewDto.lines.length, 14);
    assert.equal(lineSum(previewDto), previewDto.subtotalPaise);
    assert.deepEqual(previewDto.warnings, []);
    assert.equal(
      previewDto.lines.find((line) => line.workDate === "2026-11-11")
        ?.lineTotalPaise,
      62500,
      "HALF_DAY bills half of 120000 + 5000",
    );
    assert.equal(
      previewDto.lines.find((line) => line.workDate === "2026-11-14")
        ?.lineTotalPaise,
      0,
      "ABSENT bills nothing",
    );

    const grantA = await issuePinGrant(
      admin.token,
      "createInvoice",
      seedA.project.id,
    );
    const createdA = await create(
      admin.token,
      { projectId: seedA.project.id, month: MONTH, kind: "REGULAR" },
      { stepUpGrant: grantA.grant },
    );
    assert.equal(createdA.response.status, 200, JSON.stringify(createdA.body));
    assertValid(
      validators.success.createInvoice,
      createdA.body,
      "createInvoice FX-01",
    );
    const invoiceA = dataOf(createdA, "createInvoice FX-01");
    assert.equal(invoiceA.subtotalPaise, fx1.expected.invoiceSubtotalPaise);
    assert.equal(invoiceA.cgstPaise, fx1.expected.cgstPaise);
    assert.equal(invoiceA.sgstPaise, fx1.expected.sgstPaise);
    assert.equal(invoiceA.totalPaise, fx1.expected.invoiceTotalPaise);
    assert.equal(lineSum(invoiceA), invoiceA.subtotalPaise);
    assert.equal(invoiceA.lines.length, 14);
    assert.equal(invoiceA.invoiceNumber, "INV-2026-27-0001");
    assert.equal(invoiceA.status, "GENERATED");
    assert.equal(invoiceA.isOverdue, false);
    assert.equal(invoiceA.outstandingPaise, invoiceA.totalPaise);
    assert.equal(invoiceA.version, 1);
    assert.match(invoiceA.dueDate ?? "", /^\d{4}-\d{2}-\d{2}$/);

    const fetched = await fetchOne(admin.token, invoiceA.id!);
    assert.equal(fetched.response.status, 200, JSON.stringify(fetched.body));
    assertValid(
      validators.success.getInvoice,
      fetched.body,
      "getInvoice after create",
    );
    const fetchedDto = dataOf(fetched, "getInvoice after create");
    assert.equal(fetchedDto.invoiceNumber, invoiceA.invoiceNumber);
    assert.equal(fetchedDto.subtotalPaise, invoiceA.subtotalPaise);
    assert.deepEqual(fetchedDto.lines, invoiceA.lines);

    const listed = await list(admin.token);
    assert.equal(listed.response.status, 200, JSON.stringify(listed.body));
    assertValid(validators.success.listInvoices, listed.body, "listInvoices");
    const firstPage = listed.body.data as InvoiceDto[];
    assert.equal(firstPage.length, 1);
    assert.equal(firstPage[0].id, invoiceA.id);
    assert.equal(listed.body.meta?.hasMore, false);

    // Re-previewing the invoiced project warns about the live REGULAR invoice
    // and reports that no unclaimed days remain.
    const rePreview = await preview(admin.token, seedA.project.id);
    assert.equal(rePreview.response.status, 200, JSON.stringify(rePreview.body));
    const rePreviewDto = dataOf(rePreview, "re-preview REGULAR");
    assert.equal(rePreviewDto.lines.length, 0);
    assert.ok(
      (rePreviewDto.warnings ?? []).some((warning) =>
        warning.includes("already exists"),
      ),
      `expected a duplicate warning: ${JSON.stringify(rePreviewDto.warnings)}`,
    );

    // FX-03: the same days on a fresh project without billable allowances.
    await setPolicyRules(
      prisma,
      orgId,
      admin.id,
      { allowancesBillable: false },
      2,
      "2026-06-01",
    );
    const fx3 = fixture("FX-03");
    const seedB = await seedInvoiceWorkforce(prisma, orgId);
    await seedFxDays(prisma, orgId, seedB, admin.id);

    const previewB = await preview(admin.token, seedB.project.id);
    assert.equal(previewB.response.status, 200, JSON.stringify(previewB.body));
    const previewBDto = dataOf(previewB, "previewInvoice FX-03");
    assert.equal(previewBDto.subtotalPaise, fx3.expected.invoiceSubtotalPaise);
    assert.equal(previewBDto.cgstPaise, fx3.expected.cgstPaise);
    assert.equal(previewBDto.sgstPaise, fx3.expected.sgstPaise);
    assert.equal(previewBDto.igstPaise, 0);
    assert.equal(previewBDto.totalPaise, fx3.expected.invoiceTotalPaise);
    assert.equal(previewBDto.lines.length, 14);
    assert.deepEqual(previewBDto.warnings, []);
    assert.equal(
      previewBDto.lines.find((line) => line.workDate === "2026-11-11")
        ?.lineTotalPaise,
      60000,
      "HALF_DAY bills half of 120000 when allowances are not billable",
    );

    const grantB = await issuePinGrant(
      admin.token,
      "createInvoice",
      seedB.project.id,
    );
    const createdB = await create(
      admin.token,
      { projectId: seedB.project.id, month: MONTH, kind: "REGULAR" },
      { stepUpGrant: grantB.grant },
    );
    assert.equal(createdB.response.status, 200, JSON.stringify(createdB.body));
    const invoiceB = dataOf(createdB, "createInvoice FX-03");
    assert.equal(invoiceB.subtotalPaise, fx3.expected.invoiceSubtotalPaise);
    assert.equal(invoiceB.cgstPaise, fx3.expected.cgstPaise);
    assert.equal(invoiceB.sgstPaise, fx3.expected.sgstPaise);
    assert.equal(invoiceB.totalPaise, fx3.expected.invoiceTotalPaise);
    assert.equal(lineSum(invoiceB), invoiceB.subtotalPaise);

    const listedAgain = await list(admin.token);
    const secondPage = listedAgain.body.data as InvoiceDto[];
    const ids = new Set(secondPage.map((invoice) => invoice.id));
    assert.equal(secondPage.length, 2);
    assert.ok(ids.has(invoiceA.id));
    assert.ok(ids.has(invoiceB.id));
  });
});

test("T40-02 second regular invoice refused", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createAdminToken(prisma, orgId);
    await enrollPin(admin.token);
    const seed = await seedInvoiceWorkforce(prisma, orgId);
    await seedFxDays(prisma, orgId, seed, admin.id);

    const grantFirst = await issuePinGrant(
      admin.token,
      "createInvoice",
      seed.project.id,
    );
    const first = await create(
      admin.token,
      { projectId: seed.project.id, month: MONTH, kind: "REGULAR" },
      { stepUpGrant: grantFirst.grant },
    );
    assert.equal(first.response.status, 200, JSON.stringify(first.body));
    const firstDto = dataOf(first, "first createInvoice");

    const grantSecond = await issuePinGrant(
      admin.token,
      "createInvoice",
      seed.project.id,
    );
    const second = await create(
      admin.token,
      { projectId: seed.project.id, month: MONTH, kind: "REGULAR" },
      { stepUpGrant: grantSecond.grant },
    );
    assert.equal(second.response.status, 409, JSON.stringify(second.body));
    assert.equal(second.body.error?.code, "DUPLICATE");
    assertValid(validators.error, second.body, "duplicate createInvoice");
    assert.equal(
      (second.body.error?.details as { invoiceId?: string } | undefined)
        ?.invoiceId,
      firstDto.id,
      "the conflict names the existing invoice",
    );

    const rows = await prisma.invoice.findMany({
      where: { org_id: orgId, project_id: seed.project.id },
    });
    assert.equal(rows.length, 1, "only one invoice row exists");
  });
});

test("T40-03 late day appears on supplementary only", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createAdminToken(prisma, orgId);
    await enrollPin(admin.token);
    const seed = await seedInvoiceWorkforce(prisma, orgId);
    // Days 1-10 are marked before the regular invoice exists.
    await seedFxDays(
      prisma,
      orgId,
      seed,
      admin.id,
      FX_DATES.slice(0, 10),
    );

    const grantRegular = await issuePinGrant(
      admin.token,
      "createInvoice",
      seed.project.id,
    );
    const regular = await create(
      admin.token,
      { projectId: seed.project.id, month: MONTH, kind: "REGULAR" },
      { stepUpGrant: grantRegular.grant },
    );
    assert.equal(regular.response.status, 200, JSON.stringify(regular.body));
    const regularDto = dataOf(regular, "regular createInvoice");
    assert.equal(regularDto.lines.length, 10);

    // Day 20 is marked after the regular invoice was issued.
    await createDay(prisma, orgId, {
      employeeId: seed.employee.id,
      placementId: seed.placement.id,
      date: "2026-11-20",
      markedById: admin.id,
      status: "PRESENT",
    });

    const previewed = await preview(
      admin.token,
      seed.project.id,
      MONTH,
      "SUPPLEMENTARY",
    );
    assert.equal(previewed.response.status, 200, JSON.stringify(previewed.body));
    const previewDto = dataOf(previewed, "supplementary preview");
    assert.equal(previewDto.lines.length, 1);
    assert.equal(previewDto.lines[0].workDate, "2026-11-20");
    assert.equal(previewDto.subtotalPaise, 120000);

    const grantSupplementary = await issuePinGrant(
      admin.token,
      "createInvoice",
      seed.project.id,
    );
    const supplementary = await create(
      admin.token,
      { projectId: seed.project.id, month: MONTH, kind: "SUPPLEMENTARY" },
      { stepUpGrant: grantSupplementary.grant },
    );
    assert.equal(
      supplementary.response.status,
      200,
      JSON.stringify(supplementary.body),
    );
    const supplementaryDto = dataOf(supplementary, "supplementary create");
    assert.equal(supplementaryDto.kind, "SUPPLEMENTARY");
    assert.equal(supplementaryDto.lines.length, 1);
    assert.equal(supplementaryDto.lines[0].workDate, "2026-11-20");
    assert.equal(supplementaryDto.subtotalPaise, 120000);

    // The regular invoice never claims the late day (ux_invline_day).
    const fetchedRegular = await fetchOne(admin.token, regularDto.id!);
    const fetchedDto = dataOf(fetchedRegular, "refetched regular");
    assert.equal(fetchedDto.lines.length, 10);
    assert.ok(
      !fetchedDto.lines.some((line) => line.workDate === "2026-11-20"),
      "the late day must not appear on the regular invoice",
    );
    const supplementaryRows = await prisma.invoice.findMany({
      where: {
        org_id: orgId,
        project_id: seed.project.id,
        kind: "SUPPLEMENTARY",
      },
    });
    assert.equal(supplementaryRows.length, 1);
  });
});

test("T40-04 parallel creation yields one invoice and no number gap", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createAdminToken(prisma, orgId);
    await enrollPin(admin.token);
    const seed = await seedInvoiceWorkforce(prisma, orgId);
    await seedFxDays(prisma, orgId, seed, admin.id);
    // A second month so a later invoice exercises the same number series.
    await createDay(prisma, orgId, {
      employeeId: seed.employee.id,
      placementId: seed.placement.id,
      date: "2026-10-05",
      markedById: admin.id,
      status: "PRESENT",
    });

    const grantOne = await issuePinGrant(
      admin.token,
      "createInvoice",
      seed.project.id,
    );
    const grantTwo = await issuePinGrant(
      admin.token,
      "createInvoice",
      seed.project.id,
    );
    const body = { projectId: seed.project.id, month: MONTH, kind: "REGULAR" };
    const [one, two] = await Promise.all([
      create(admin.token, body, {
        idempotencyKey: randomUUID(),
        stepUpGrant: grantOne.grant,
      }),
      create(admin.token, body, {
        idempotencyKey: randomUUID(),
        stepUpGrant: grantTwo.grant,
      }),
    ]);

    const statuses = [one.response.status, two.response.status].sort();
    assert.deepEqual(statuses, [200, 409], JSON.stringify([one.body, two.body]));
    const winner = one.response.status === 200 ? one : two;
    const loser = one.response.status === 200 ? two : one;
    const winnerDto = dataOf(winner, "winning createInvoice");
    assert.equal(winnerDto.invoiceNumber, "INV-2026-27-0001");
    assert.equal(loser.body.error?.code, "DUPLICATE");
    assert.equal(
      (loser.body.error?.details as { invoiceId?: string } | undefined)
        ?.invoiceId,
      winnerDto.id,
    );

    const liveRegulars = await prisma.invoice.findMany({
      where: {
        org_id: orgId,
        project_id: seed.project.id,
        period_start: dateOnly("2026-11-01"),
        kind: "REGULAR",
        status: { not: "VOID" },
      },
    });
    assert.equal(liveRegulars.length, 1);

    // The rolled-back attempt must not have consumed a number.
    const grantNext = await issuePinGrant(
      admin.token,
      "createInvoice",
      seed.project.id,
    );
    const next = await create(
      admin.token,
      { projectId: seed.project.id, month: "2026-10", kind: "REGULAR" },
      { stepUpGrant: grantNext.grant },
    );
    assert.equal(next.response.status, 200, JSON.stringify(next.body));
    const nextDto = dataOf(next, "next month createInvoice");
    assert.equal(nextDto.invoiceNumber, "INV-2026-27-0002");

    const series = await prisma.number_series.findUnique({
      where: {
        org_id_doc_type_fiscal_year: {
          org_id: orgId,
          doc_type: "INVOICE",
          fiscal_year: "2026-27",
        },
      },
    });
    assert.equal(series?.next_no, 3, "no number was skipped");
  });
});

test("T40-05 internal project cannot be invoiced", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createAdminToken(prisma, orgId);
    await enrollPin(admin.token);
    const seed = await seedInvoiceWorkforce(prisma, orgId, {
      internal: true,
    });
    await seedFxDays(prisma, orgId, seed, admin.id);

    const previewed = await preview(admin.token, seed.project.id);
    assert.equal(
      previewed.response.status,
      422,
      JSON.stringify(previewed.body),
    );
    assert.equal(previewed.body.error?.code, "BUSINESS_RULE");
    assertValid(validators.error, previewed.body, "previewInvoice INTERNAL");

    const grant = await issuePinGrant(
      admin.token,
      "createInvoice",
      seed.project.id,
    );
    const created = await create(
      admin.token,
      { projectId: seed.project.id, month: MONTH, kind: "REGULAR" },
      { stepUpGrant: grant.grant },
    );
    assert.equal(created.response.status, 422, JSON.stringify(created.body));
    assert.equal(created.body.error?.code, "BUSINESS_RULE");
    assertValid(validators.error, created.body, "createInvoice INTERNAL");

    const rows = await prisma.invoice.findMany({ where: { org_id: orgId } });
    assert.equal(rows.length, 0, "no invoice row may exist");
  });
});

test("T40-06 role matrix and void blocked by payments", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    const admin = tokens.ADMIN;
    await enrollPin(admin.token);
    await enrollPin(tokens.SUPER_ADMIN.token);
    const seed = await seedInvoiceWorkforce(prisma, orgId);
    await seedFxDays(prisma, orgId, seed, admin.id);
    await createDay(prisma, orgId, {
      employeeId: seed.employee.id,
      placementId: seed.placement.id,
      date: "2026-10-05",
      markedById: admin.id,
      status: "PRESENT",
    });

    const grant = await issuePinGrant(
      admin.token,
      "createInvoice",
      seed.project.id,
    );
    const created = await create(
      admin.token,
      { projectId: seed.project.id, month: MONTH, kind: "REGULAR" },
      { stepUpGrant: grant.grant },
    );
    assert.equal(created.response.status, 200, JSON.stringify(created.body));
    const invoice = dataOf(created, "role matrix createInvoice");

    // previewInvoice / createInvoice / voidInvoice: SUPER_ADMIN + ADMIN only.
    for (const role of ["SUPER_ADMIN", "ADMIN"] as const) {
      const allowed = await preview(tokens[role].token, seed.project.id);
      assert.equal(
        allowed.response.status,
        200,
        `previewInvoice allows ${role}: ${JSON.stringify(allowed.body)}`,
      );
    }
    for (const role of ["SUPERVISOR", "EMPLOYEE", "VIEWER"] as const) {
      const denied = await preview(tokens[role].token, seed.project.id);
      assert.equal(
        denied.response.status,
        403,
        `previewInvoice denies ${role}: ${JSON.stringify(denied.body)}`,
      );
      assert.equal(denied.body.error?.code, "FORBIDDEN");
      assertValid(validators.error, denied.body, `previewInvoice ${role}`);

      const createDenied = await create(tokens[role].token, {
        projectId: seed.project.id,
        month: "2026-10",
        kind: "REGULAR",
      });
      assert.equal(
        createDenied.response.status,
        403,
        `createInvoice denies ${role}: ${JSON.stringify(createDenied.body)}`,
      );
      assertValid(validators.error, createDenied.body, `createInvoice ${role}`);

      const voidDenied = await voidOne(tokens[role].token, invoice.id!, {
        reason: "denied",
        version: 1,
      });
      assert.equal(
        voidDenied.response.status,
        403,
        `voidInvoice denies ${role}: ${JSON.stringify(voidDenied.body)}`,
      );
      assertValid(validators.error, voidDenied.body, `voidInvoice ${role}`);
    }

    // SUPER_ADMIN can create too, on a month with an unclaimed day.
    const saGrant = await issuePinGrant(
      tokens.SUPER_ADMIN.token,
      "createInvoice",
      seed.project.id,
    );
    const saCreate = await create(
      tokens.SUPER_ADMIN.token,
      { projectId: seed.project.id, month: "2026-10", kind: "REGULAR" },
      { stepUpGrant: saGrant.grant },
    );
    assert.equal(saCreate.response.status, 200, JSON.stringify(saCreate.body));

    // listInvoices / getInvoice: SUPER_ADMIN, ADMIN, SUPERVISOR, VIEWER.
    for (const role of [
      "SUPER_ADMIN",
      "ADMIN",
      "SUPERVISOR",
      "VIEWER",
    ] as const) {
      const listed = await list(tokens[role].token);
      assert.equal(
        listed.response.status,
        200,
        `listInvoices allows ${role}: ${JSON.stringify(listed.body)}`,
      );
      const fetched = await fetchOne(tokens[role].token, invoice.id!);
      assert.equal(
        fetched.response.status,
        200,
        `getInvoice allows ${role}: ${JSON.stringify(fetched.body)}`,
      );
    }
    const employeeList = await list(tokens.EMPLOYEE.token);
    assert.equal(employeeList.response.status, 403);
    assertValid(validators.error, employeeList.body, "listInvoices EMPLOYEE");
    const employeeGet = await fetchOne(tokens.EMPLOYEE.token, invoice.id!);
    assert.equal(employeeGet.response.status, 403);
    assertValid(validators.error, employeeGet.body, "getInvoice EMPLOYEE");

    // A recorded payment makes the invoice immutable until T41 reverses it.
    await prisma.invoice_payment.create({
      data: {
        invoice_id: invoice.id!,
        entry_type: "PAYMENT",
        amount_paise: BigInt(500000),
        received_on: dateOnly("2026-11-15"),
        method: "BANK_TRANSFER",
        recorded_by: admin.id,
      },
    });
    const voidGrant = await issuePinGrant(
      admin.token,
      "voidInvoice",
      invoice.id!,
    );
    const blocked = await voidOne(
      admin.token,
      invoice.id!,
      { reason: "Client disputed the month", version: 1 },
      { stepUpGrant: voidGrant.grant },
    );
    assert.equal(blocked.response.status, 409, JSON.stringify(blocked.body));
    assert.equal(blocked.body.error?.code, "CONFLICT");
    assertValid(validators.error, blocked.body, "voidInvoice with payment");

    const unchanged = await prisma.invoice.findUnique({
      where: { id: invoice.id! },
    });
    assert.equal(unchanged?.status, "GENERATED");
    assert.equal(unchanged?.version, 1, "a refused void bumps nothing");
  });
});

test("T40-07 invalid input and cross-org access", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createAdminToken(prisma, orgId);
    await enrollPin(admin.token);
    const seed = await seedInvoiceWorkforce(prisma, orgId);
    await seedFxDays(prisma, orgId, seed, admin.id);

    const badMonth = await preview(admin.token, seed.project.id, "banana");
    assert.equal(badMonth.response.status, 400, JSON.stringify(badMonth.body));
    assert.equal(badMonth.body.error?.code, "VALIDATION_FAILED");
    assert.ok(
      (badMonth.body.error?.fields ?? []).length > 0,
      "validation failures list fields",
    );
    assertValid(validators.error, badMonth.body, "previewInvoice bad month");

    const impossibleMonth = await preview(
      admin.token,
      seed.project.id,
      "2026-13",
    );
    assert.equal(
      impossibleMonth.response.status,
      400,
      JSON.stringify(impossibleMonth.body),
    );

    // projectId is required and must be a UUID.
    const noProject = await invoke(
      previewInvoice as Handler,
      makeRequest(
        "GET",
        `/invoices/preview?month=${MONTH}&kind=REGULAR`,
        { token: admin.token },
      ),
    );
    assert.equal(noProject.response.status, 400, JSON.stringify(noProject.body));
    assert.equal(noProject.body.error?.code, "VALIDATION_FAILED");

    const createNoProject = await create(admin.token, {
      month: MONTH,
      kind: "REGULAR",
    });
    assert.equal(
      createNoProject.response.status,
      400,
      JSON.stringify(createNoProject.body),
    );
    assertValid(
      validators.error,
      createNoProject.body,
      "createInvoice without projectId",
    );

    const badCursor = await list(admin.token, "?cursor=not-a-cursor");
    assert.equal(badCursor.response.status, 400, JSON.stringify(badCursor.body));
    assert.equal(badCursor.body.error?.code, "VALIDATION_FAILED");
    assertValid(validators.error, badCursor.body, "listInvoices bad cursor");

    const unknown = await fetchOne(admin.token, randomUUID());
    assert.equal(unknown.response.status, 404, JSON.stringify(unknown.body));
    assert.equal(unknown.body.error?.code, "NOT_FOUND");
    assertValid(validators.error, unknown.body, "getInvoice unknown id");

    // An invoice of another organisation must be invisible to this one.
    const org2 = randomUUID();
    await prisma.organization.create({
      data: {
        id: org2,
        name: `T40 Other Organization ${org2}`,
        state: "Maharashtra",
        state_code: "27",
      },
    });
    const otherAdmin = await createAdminToken(prisma, org2);
    await enrollPin(otherAdmin.token);
    const otherSeed = await seedInvoiceWorkforce(prisma, org2);
    await seedFxDays(prisma, org2, otherSeed, otherAdmin.id, [
      "2026-11-01",
    ]);
    const otherGrant = await issuePinGrant(
      otherAdmin.token,
      "createInvoice",
      otherSeed.project.id,
    );
    const otherCreated = await create(
      otherAdmin.token,
      { projectId: otherSeed.project.id, month: MONTH, kind: "REGULAR" },
      { stepUpGrant: otherGrant.grant },
    );
    assert.equal(
      otherCreated.response.status,
      200,
      JSON.stringify(otherCreated.body),
    );
    const otherDto = dataOf(otherCreated, "other org createInvoice");

    const crossOrg = await fetchOne(admin.token, otherDto.id!);
    assert.equal(crossOrg.response.status, 404, JSON.stringify(crossOrg.body));
    assert.equal(crossOrg.body.error?.code, "NOT_FOUND");

    const ownGrant = await issuePinGrant(
      admin.token,
      "createInvoice",
      seed.project.id,
    );
    const ownCreated = await create(
      admin.token,
      { projectId: seed.project.id, month: MONTH, kind: "REGULAR" },
      { stepUpGrant: ownGrant.grant },
    );
    assert.equal(ownCreated.response.status, 200, JSON.stringify(ownCreated.body));
    const ownDto = dataOf(ownCreated, "own createInvoice");

    const crossList = await list(admin.token);
    assert.equal(crossList.response.status, 200, JSON.stringify(crossList.body));
    const ids = (crossList.body.data as InvoiceDto[]).map(
      (entry) => entry.id,
    );
    assert.deepEqual(ids, [ownDto.id], "only this org's invoices are listed");
  });
});

test("T40-08 step-up and idempotent replay", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createAdminToken(prisma, orgId);
    await enrollPin(admin.token);
    const seed = await seedInvoiceWorkforce(prisma, orgId);
    await seedFxDays(prisma, orgId, seed, admin.id);
    const body = { projectId: seed.project.id, month: MONTH, kind: "REGULAR" };

    const noGrant = await create(admin.token, body);
    assert.equal(noGrant.response.status, 412, JSON.stringify(noGrant.body));
    assert.equal(noGrant.body.error?.code, "STEP_UP_REQUIRED");
    assertValid(validators.error, noGrant.body, "createInvoice without grant");
    const denyAudit = await prisma.security_audit_log.findFirst({
      where: { action: "invoice.create", result: "DENY" },
    });
    assert.ok(denyAudit, "a missing grant is audited as DENY");
    assert.equal(
      (denyAudit.metadata as { reason?: string } | null)?.reason,
      "step_up_required",
    );

    const grant = await issuePinGrant(
      admin.token,
      "createInvoice",
      seed.project.id,
    );
    const successKey = randomUUID();
    const created = await create(admin.token, body, {
      idempotencyKey: successKey,
      stepUpGrant: grant.grant,
    });
    assert.equal(created.response.status, 200, JSON.stringify(created.body));
    assertValid(
      validators.success.createInvoice,
      created.body,
      "createInvoice with grant",
    );
    const invoice = dataOf(created, "createInvoice with grant");

    const replayed = await create(admin.token, body, {
      idempotencyKey: successKey,
      stepUpGrant: grant.grant,
    });
    assert.equal(replayed.response.status, 200, JSON.stringify(replayed.body));
    assert.deepEqual(
      replayed.body.data,
      created.body.data,
      "an idempotent replay returns the stored response",
    );

    const conflicting = await create(
      admin.token,
      { ...body, kind: "SUPPLEMENTARY" },
      { idempotencyKey: successKey },
    );
    assert.equal(
      conflicting.response.status,
      409,
      JSON.stringify(conflicting.body),
    );
    assert.equal(conflicting.body.error?.code, "IDEMPOTENCY_CONFLICT");
    assertValid(
      validators.error,
      conflicting.body,
      "createInvoice idempotency conflict",
    );

    const staleVoid = await voidOne(
      admin.token,
      invoice.id!,
      { reason: "Stale version", version: 99 },
      { stepUpGrant: (await issuePinGrant(admin.token, "voidInvoice", invoice.id!)).grant },
    );
    assert.equal(
      staleVoid.response.status,
      412,
      JSON.stringify(staleVoid.body),
    );
    assert.equal(staleVoid.body.error?.code, "VERSION_CONFLICT");
    assertValid(validators.error, staleVoid.body, "voidInvoice stale version");

    const noGrantVoid = await voidOne(admin.token, invoice.id!, {
      reason: "No grant yet",
      version: 1,
    });
    assert.equal(
      noGrantVoid.response.status,
      412,
      JSON.stringify(noGrantVoid.body),
    );
    assert.equal(noGrantVoid.body.error?.code, "STEP_UP_REQUIRED");
    assertValid(
      validators.error,
      noGrantVoid.body,
      "voidInvoice without grant",
    );

    const voidGrant = await issuePinGrant(
      admin.token,
      "voidInvoice",
      invoice.id!,
    );
    const voidKey = randomUUID();
    const voided = await voidOne(
      admin.token,
      invoice.id!,
      { reason: "Client disputed the month", version: 1 },
      { idempotencyKey: voidKey, stepUpGrant: voidGrant.grant },
    );
    assert.equal(voided.response.status, 200, JSON.stringify(voided.body));
    assertValid(
      validators.success.voidInvoice,
      voided.body,
      "voidInvoice with grant",
    );
    const voidedDto = dataOf(voided, "voidInvoice with grant");
    assert.equal(voidedDto.status, "VOID");
    assert.equal(voidedDto.version, 2);

    const lines = await prisma.invoice_line.findMany({
      where: { invoice_id: invoice.id! },
    });
    assert.ok(lines.length > 0);
    assert.ok(
      lines.every((line) => line.voided_at !== null),
      "void marks every line voided in the same transaction",
    );

    const voidReplay = await voidOne(
      admin.token,
      invoice.id!,
      { reason: "Client disputed the month", version: 1 },
      { idempotencyKey: voidKey, stepUpGrant: voidGrant.grant },
    );
    assert.equal(voidReplay.response.status, 200, JSON.stringify(voidReplay.body));
    assert.deepEqual(voidReplay.body.data, voided.body.data);
  });
});
