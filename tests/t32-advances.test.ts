import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test, { after } from "node:test";

import bcrypt from "bcryptjs";

import { POST as login } from "../src/app/api/mobile/v1/auth/login/route";
import { POST as setPin } from "../src/app/api/mobile/v1/me/step-up/pin/route";
import { POST as stepUpVerify } from "../src/app/api/mobile/v1/me/step-up/verify/route";
import { POST as draftPayRun } from "../src/app/api/mobile/v1/payroll/runs/route";
import { POST as lockPayRun } from "../src/app/api/mobile/v1/payroll/runs/[id]/lock/route";
import {
  GET as listAdvancesRoute,
  POST as giveAdvanceRoute,
} from "../src/app/api/mobile/v1/advances/route";
import { POST as adjustAdvanceRoute } from "../src/app/api/mobile/v1/advances/[id]/adjustments/route";
import { GET as listMyAdvancesRoute } from "../src/app/api/mobile/v1/me/advances/route";
import {
  GET as listRecoveriesRoute,
  POST as createRecoveryRoute,
} from "../src/app/api/mobile/v1/expense-recoveries/route";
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
const handoff = path.join(root, "payroll-chat-ui-ux", "payroll_handoff");
const openapiPath = path.join(handoff, "openapi.yaml");
const canonicalPath = path.join(handoff, "fixtures", "canonical.json");

process.env.AUTH_SECRET ??= "t32-test-secret-0123456789abcdef";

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
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T32 tests",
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
  const name = `erp_t32_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
    await prisma.organization.create({
      data: { id: orgId, name: `T32 Organization ${orgId}` },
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
  const email = `t32-${id}@example.test`;
  const password = "Password123!";
  const name = fullName ?? `T32 ${role}`;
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
      listAdvances: success("/advances", "get"),
      giveAdvance: success("/advances", "post"),
      adjustAdvance: success("/advances/{id}/adjustments", "post"),
      listMyAdvances: success("/me/advances", "get"),
      listRecoveries: success("/expense-recoveries", "get"),
      createRecovery: success("/expense-recoveries", "post"),
      draftPayRun: success("/payroll/runs", "post"),
      lockPayRun: success("/payroll/runs/{id}/lock", "post"),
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

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function addDays(value: string, days: number): string {
  const date = dateOnly(value);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function createProject(
  prisma: TestPrisma,
  orgId: string,
  name = "T32 Site",
): Promise<{ id: string }> {
  return prisma.project.create({
    data: {
      org_id: orgId,
      kind: "INTERNAL",
      name: `${name} ${randomUUID().slice(0, 8)}`,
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
      code: `T32_${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`,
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
    endDate?: string;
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
      end_date: input.endDate ? dateOnly(input.endDate) : null,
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
    isNightShift?: boolean;
    costRatePaise?: number;
    billRatePaise?: number;
    nightAllowancePaise?: number;
    otherAllowancePaise?: number;
  },
) {
  return prisma.attendance_day.create({
    data: {
      org_id: orgId,
      employee_id: input.employeeId,
      placement_id: input.placementId,
      work_date: dateOnly(input.date),
      shift_no: 1,
      is_night_shift: input.isNightShift ?? false,
      status: input.status ?? "PRESENT",
      cost_rate_paise: BigInt(input.costRatePaise ?? 80000),
      bill_rate_paise: BigInt(input.billRatePaise ?? 120000),
      night_allowance_paise: BigInt(
        input.isNightShift ? (input.nightAllowancePaise ?? 10000) : 0,
      ),
      other_allowance_paise: BigInt(input.otherAllowancePaise ?? 5000),
      marked_by_id: input.markedById,
      mark_source: "WEB",
      version: 1,
    },
  });
}

type Seed = {
  project: { id: string };
  role: { id: string };
  employee: TestUser;
  placement: { id: string };
};

async function seedWorkforce(
  prisma: TestPrisma,
  orgId: string,
  options: { weeklyOffDays?: number[] } = {},
): Promise<Seed> {
  const project = await createProject(prisma, orgId);
  const role = await createRole(prisma, orgId);
  const employee = await createUser(prisma, orgId, "EMPLOYEE");
  const placement = await createPlacement(prisma, orgId, {
    employeeId: employee.id,
    projectId: project.id,
    jobRoleId: role.id,
    weeklyOffDays: options.weeklyOffDays ?? [],
  });
  return { project, role, employee, placement };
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

type PayItemDto = {
  kind: string;
  description: string;
  workDate?: string;
  amountPaise: number;
};

type PayLineDto = {
  id: string;
  employeeId: string;
  name: string;
  payableDays: number;
  grossPaise: number;
  netPaise: number;
  status: string;
  items: PayItemDto[];
  version: number;
};

type PayRunDto = {
  id: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  lines: PayLineDto[];
  policyVersion: string;
  unmarkedDays: number;
  version: number;
};

type AdvanceDto = {
  id: string;
  employeeId: string;
  givenPaise: number;
  repaidPaise: number;
  outstandingPaise: number;
  givenOn: string;
};

type RecoveryDto = {
  id?: string;
  employeeId: string;
  category: string;
  amountPaise: number;
  effectiveDate: string;
  reason: string;
  status?: string;
};

async function draftRun(
  token: string,
  body: unknown,
  idempotencyKey = randomUUID(),
): Promise<ApiResult> {
  return invoke(
    draftPayRun as Handler,
    makeRequest("POST", "/payroll/runs", { token, body, idempotencyKey }),
  );
}

async function lockRun(
  token: string,
  runId: string,
  body: unknown,
  options: { idempotencyKey?: string; stepUpGrant?: string } = {},
): Promise<ApiResult> {
  return invoke(
    lockPayRun as Handler,
    makeRequest("POST", `/payroll/runs/${runId}/lock`, {
      token,
      body,
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
      stepUpGrant: options.stepUpGrant,
    }),
    { id: runId },
  );
}

async function listAdvances(
  token: string,
  query = "",
): Promise<ApiResult> {
  return invoke(
    listAdvancesRoute as Handler,
    makeRequest("GET", `/advances${query}`, { token }),
  );
}

async function giveAdvance(
  token: string,
  body: unknown,
  options: { idempotencyKey?: string; stepUpGrant?: string } = {},
): Promise<ApiResult> {
  return invoke(
    giveAdvanceRoute as Handler,
    makeRequest("POST", "/advances", {
      token,
      body,
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
      stepUpGrant: options.stepUpGrant,
    }),
  );
}

async function adjustAdvance(
  token: string,
  advanceId: string,
  body: unknown,
  options: { idempotencyKey?: string; stepUpGrant?: string } = {},
): Promise<ApiResult> {
  return invoke(
    adjustAdvanceRoute as Handler,
    makeRequest("POST", `/advances/${advanceId}/adjustments`, {
      token,
      body,
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
      stepUpGrant: options.stepUpGrant,
    }),
    { id: advanceId },
  );
}

async function listMyAdvances(
  token: string,
  query = "",
): Promise<ApiResult> {
  return invoke(
    listMyAdvancesRoute as Handler,
    makeRequest("GET", `/me/advances${query}`, { token }),
  );
}

async function listRecoveries(
  token: string,
  query = "",
): Promise<ApiResult> {
  return invoke(
    listRecoveriesRoute as Handler,
    makeRequest("GET", `/expense-recoveries${query}`, { token }),
  );
}

async function createRecovery(
  token: string,
  body: unknown,
  options: { idempotencyKey?: string; stepUpGrant?: string } = {},
): Promise<ApiResult> {
  return invoke(
    createRecoveryRoute as Handler,
    makeRequest("POST", "/expense-recoveries", {
      token,
      body,
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
      stepUpGrant: options.stepUpGrant,
    }),
  );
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
  resourceId?: string,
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

/**
 * Seeds the FX-01 attendance month: 10 PRESENT, 2 HALF_DAY, 1 WFH and
 * 1 ABSENT day at the fixture rates, so a draft run's gross is exactly
 * FX-01 payGrossPaise (1020000 paise).
 */
async function seedFx01Days(
  prisma: TestPrisma,
  orgId: string,
  seed: Seed,
  markedById: string,
  startDate: string,
): Promise<{ dates: string[]; periodStart: string; periodEnd: string }> {
  const fx = fixture("FX-01");
  const statuses = fx.input.days as string[];
  const dates = statuses.map((_, index) => addDays(startDate, index));
  for (const [index, status] of statuses.entries()) {
    await createDay(prisma, orgId, {
      employeeId: seed.employee.id,
      placementId: seed.placement.id,
      date: dates[index]!,
      markedById,
      status,
      isNightShift: fx.input.nightShift as boolean,
      costRatePaise: fx.input.costRatePaise as number,
      nightAllowancePaise: fx.input.nightAllowancePaise as number,
      otherAllowancePaise: fx.input.otherAllowancePaise as number,
    });
  }
  return {
    dates,
    periodStart: dates[0]!,
    periodEnd: dates[dates.length - 1]!,
  };
}

function recoveryTotal(
  run: PayRunDto,
  kind: "ADVANCE_RECOVERY" | "EXPENSE_RECOVERY",
): number {
  return run.lines.reduce(
    (total, line) =>
      total +
      line.items
        .filter((item) => item.kind === kind)
        .reduce((sum, item) => sum + Math.abs(item.amountPaise), 0),
    0,
  );
}

function advanceFor(
  advances: readonly AdvanceDto[],
  employeeId: string,
): AdvanceDto {
  const found = advances.find((entry) => entry.employeeId === employeeId);
  assert.ok(found, `an advance row exists for ${employeeId}`);
  return found;
}

// ---------------------------------------------------------------------------
// T32-01 … T32-03: the required tests
// ---------------------------------------------------------------------------

test("T32-01 FX-05", async () => {
  const fx05 = fixture("FX-05");
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    await enrollPin(token);
    const seed = await seedWorkforce(prisma, orgId);
    const fx01 = await seedFx01Days(
      prisma,
      orgId,
      seed,
      admin.id,
      "2026-02-02",
    );

    // The fixture drives the numbers: gross 1020000, outstanding 500000,
    // cap 25% -> recovery 255000, net 765000, outstanding after 245000.
    assert.equal(fx05.input.grossPaise, 1020000);
    assert.equal(fx05.input.outstandingPaise, 500000);
    assert.equal(fx05.input.capPercent, 25);

    const grant = (await issuePinGrant(token, "giveAdvance")).grant;
    const given = await giveAdvance(
      token,
      {
        employeeIds: [seed.employee.id],
        amountPaise: fx05.input.outstandingPaise,
        givenOn: "2026-01-31",
        note: "FX-05 advance",
      },
      { stepUpGrant: grant },
    );
    assert.equal(given.response.status, 200, JSON.stringify(given.body));
    assertValid(validators.success.giveAdvance, given.body, "giveAdvance");
    const created = given.body.data as AdvanceDto[];
    assert.equal(created.length, 1, "one advance per person in the batch");
    assert.equal(created[0]!.givenPaise, fx05.input.outstandingPaise);
    assert.equal(created[0]!.repaidPaise, 0);
    assert.equal(created[0]!.outstandingPaise, fx05.input.outstandingPaise);

    const drafted = await draftRun(token, {
      periodStart: fx01.periodStart,
      periodEnd: fx01.periodEnd,
    });
    assert.equal(drafted.response.status, 200, JSON.stringify(drafted.body));
    assertValid(validators.success.draftPayRun, drafted.body, "draftPayRun");
    const run = drafted.body.data as PayRunDto;
    assert.equal(run.lines.length, 1);
    const line = run.lines[0]!;
    assert.equal(
      line.grossPaise,
      fx05.input.grossPaise,
      "the run's gross is FX-01's",
    );
    assert.equal(
      line.netPaise,
      fx05.expected.netPaise,
      "FX-05 net after the 25% cap",
    );
    const recoveryItem = line.items.find(
      (item) => item.kind === "ADVANCE_RECOVERY",
    );
    assert.ok(recoveryItem, "the draft stages an ADVANCE_RECOVERY item");
    assert.equal(
      recoveryItem!.amountPaise,
      -fx05.expected.recoveryPaise,
      "FX-05 recoveryPaise, charged as a negative item",
    );

    const storedLine = await prisma.pay_line.findFirstOrThrow({
      where: { pay_run_id: run.id },
    });
    assert.equal(storedLine.gross_paise, BigInt(fx05.input.grossPaise));
    assert.equal(storedLine.net_paise, BigInt(fx05.expected.netPaise));

    const listed = await listAdvances(token);
    assert.equal(listed.response.status, 200, JSON.stringify(listed.body));
    assertValid(validators.success.listAdvances, listed.body, "listAdvances");
    const after = advanceFor(
      listed.body.data as AdvanceDto[],
      seed.employee.id,
    );
    assert.equal(
      after.outstandingPaise,
      fx05.expected.outstandingAfterPaise,
      "FX-05 outstandingAfterPaise once the draft claims its recovery",
    );
    assert.equal(after.repaidPaise, fx05.expected.recoveryPaise);
    assert.equal(after.givenPaise, fx05.input.outstandingPaise);
  });
});

test("T32-02 two concurrent runs cannot recover the same money twice", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    await enrollPin(token);
    const seed = await seedWorkforce(prisma, orgId);

    const feb = await seedFx01Days(prisma, orgId, seed, admin.id, "2026-02-02");
    const mar = await seedFx01Days(prisma, orgId, seed, admin.id, "2026-03-02");

    const advanceGrant = (await issuePinGrant(token, "giveAdvance")).grant;
    const given = await giveAdvance(
      token,
      {
        employeeIds: [seed.employee.id],
        amountPaise: 500000,
        givenOn: "2026-01-31",
        note: "concurrent recovery",
      },
      { stepUpGrant: advanceGrant },
    );
    assert.equal(given.response.status, 200, JSON.stringify(given.body));

    const recoveryGrant = (await issuePinGrant(token, "createRecovery")).grant;
    const recovery = await createRecovery(
      token,
      {
        employeeId: seed.employee.id,
        category: "Uniform",
        amountPaise: 300000,
        effectiveDate: "2026-02-01",
        reason: "Recoverable uniform issue",
      },
      { stepUpGrant: recoveryGrant },
    );
    assert.equal(recovery.response.status, 200, JSON.stringify(recovery.body));

    // Two different periods, so neither draft blocks on the other's period
    // lock: only the recovery staging must serialise them.
    const [first, second] = await Promise.all([
      draftRun(token, { periodStart: feb.periodStart, periodEnd: feb.periodEnd }),
      draftRun(token, { periodStart: mar.periodStart, periodEnd: mar.periodEnd }),
    ]);
    assert.equal(first.response.status, 200, JSON.stringify(first.body));
    assert.equal(second.response.status, 200, JSON.stringify(second.body));
    const runs = [
      first.body.data as PayRunDto,
      second.body.data as PayRunDto,
    ];
    assert.equal(runs[0]!.id !== runs[1]!.id, true, "two separate runs");

    const advanceRecovered = runs.reduce(
      (total, run) => total + recoveryTotal(run, "ADVANCE_RECOVERY"),
      0,
    );
    const expenseRecovered = runs.reduce(
      (total, run) => total + recoveryTotal(run, "EXPENSE_RECOVERY"),
      0,
    );
    assert.equal(
      advanceRecovered,
      500000,
      "the outstanding advance is recovered exactly once across both runs",
    );
    assert.equal(
      expenseRecovered,
      300000,
      "the expense recovery is collected exactly once across both runs",
    );
    for (const run of runs) {
      const line = run.lines[0]!;
      assert.ok(line.netPaise >= 0, "net is never negative");
      const charged =
        recoveryTotal(run, "ADVANCE_RECOVERY") +
        recoveryTotal(run, "EXPENSE_RECOVERY");
      assert.equal(
        line.netPaise,
        line.grossPaise - charged,
        "net = gross minus exactly the recoveries charged to this line",
      );
    }

    const listed = await listAdvances(token);
    assert.equal(listed.response.status, 200, JSON.stringify(listed.body));
    assert.equal(
      advanceFor(listed.body.data as AdvanceDto[], seed.employee.id)
        .outstandingPaise,
      0,
      "nothing is left outstanding once both runs have claimed their share",
    );

    const recoveries = await listRecoveries(token);
    assert.equal(recoveries.response.status, 200, JSON.stringify(recoveries.body));
    const recoveryRow = (recoveries.body.data as RecoveryDto[])[0]!;
    assert.equal(recoveryRow.amountPaise, 300000, "one row, never duplicated");
  });
});

test("T32-03 recovery never makes net negative", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    await enrollPin(token);
    const seed = await seedWorkforce(prisma, orgId);

    // One PRESENT day: 80000 + 5000 other allowance = 85000 paise gross.
    await createDay(prisma, orgId, {
      employeeId: seed.employee.id,
      placementId: seed.placement.id,
      date: "2026-04-06",
      markedById: admin.id,
      status: "PRESENT",
    });
    await createDay(prisma, orgId, {
      employeeId: seed.employee.id,
      placementId: seed.placement.id,
      date: "2026-04-07",
      markedById: admin.id,
      status: "PRESENT",
    });

    const advanceGrant = (await issuePinGrant(token, "giveAdvance")).grant;
    const given = await giveAdvance(
      token,
      {
        employeeIds: [seed.employee.id],
        amountPaise: 100000,
        givenOn: "2026-04-01",
        note: "bigger than the pay",
      },
      { stepUpGrant: advanceGrant },
    );
    assert.equal(given.response.status, 200, JSON.stringify(given.body));

    const recoveryGrant = (await issuePinGrant(token, "createRecovery")).grant;
    const recovery = await createRecovery(
      token,
      {
        employeeId: seed.employee.id,
        category: "Damage",
        amountPaise: 500000,
        effectiveDate: "2026-04-01",
        reason: "Recovery far larger than one day of pay",
      },
      { stepUpGrant: recoveryGrant },
    );
    assert.equal(recovery.response.status, 200, JSON.stringify(recovery.body));

    const first = await draftRun(token, {
      periodStart: "2026-04-06",
      periodEnd: "2026-04-06",
    });
    assert.equal(first.response.status, 200, JSON.stringify(first.body));
    assertValid(validators.success.draftPayRun, first.body, "draftPayRun");
    const runOne = first.body.data as PayRunDto;
    const lineOne = runOne.lines[0]!;
    const chargedOne =
      recoveryTotal(runOne, "ADVANCE_RECOVERY") +
      recoveryTotal(runOne, "EXPENSE_RECOVERY");
    assert.equal(lineOne.grossPaise, 85000, "one day of pay");
    assert.equal(
      lineOne.netPaise,
      0,
      "recovery is capped so the net never goes below zero",
    );
    assert.equal(
      chargedOne,
      lineOne.grossPaise,
      "at most the whole gross is recovered in one run",
    );
    const stored = await prisma.pay_line.findFirstOrThrow({
      where: { pay_run_id: runOne.id },
    });
    assert.ok(stored.net_paise >= BigInt(0), "stored net_paise CHECK holds");

    const advances = await listAdvances(token);
    assert.equal(advances.response.status, 200, JSON.stringify(advances.body));
    const advance = advanceFor(
      advances.body.data as AdvanceDto[],
      seed.employee.id,
    );
    assert.equal(
      advance.outstandingPaise,
      100000 - recoveryTotal(runOne, "ADVANCE_RECOVERY"),
      "the uncollected advance balance stays in the ledger",
    );

    // The uncollected remainder is still there for the next run.
    const second = await draftRun(token, {
      periodStart: "2026-04-07",
      periodEnd: "2026-04-07",
    });
    assert.equal(second.response.status, 200, JSON.stringify(second.body));
    const runTwo = second.body.data as PayRunDto;
    const lineTwo = runTwo.lines[0]!;
    assert.equal(lineTwo.netPaise, 0, "still floored at zero");
    const totalCharged =
      chargedOne +
      recoveryTotal(runTwo, "ADVANCE_RECOVERY") +
      recoveryTotal(runTwo, "EXPENSE_RECOVERY");
    assert.ok(
      totalCharged <= 500000 + 100000,
      "never more than the outstanding advance plus the approved recovery",
    );

    const recoveries = await listRecoveries(token);
    assert.equal(recoveries.response.status, 200, JSON.stringify(recoveries.body));
    const row = (recoveries.body.data as RecoveryDto[])[0]!;
    assert.equal(row.amountPaise, 500000, "the approved amount never changes");
    assert.equal(
      row.status,
      "APPROVED",
      "an only partially collected recovery stays approved",
    );
  });
});

// ---------------------------------------------------------------------------
// T32-04 … T32-09: per-operation contract coverage
// ---------------------------------------------------------------------------

test("T32-04 giveAdvance success, replay, forbidden roles and invalid input", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    await enrollPin(tokens.ADMIN.token);
    const seed = await seedWorkforce(prisma, orgId);

    for (const role of ["SUPERVISOR", "EMPLOYEE", "VIEWER"] as const) {
      const denied = await giveAdvance(tokens[role].token, {
        employeeIds: [seed.employee.id],
        amountPaise: 100000,
        givenOn: "2026-04-01",
      });
      assert.equal(
        denied.response.status,
        403,
        `${role} is refused: ${JSON.stringify(denied.body)}`,
      );
      assertValid(validators.error, denied.body, `giveAdvance ${role}`);
      assert.equal(denied.body.error?.code, "FORBIDDEN");
    }

    const noGrant = await giveAdvance(
      tokens.ADMIN.token,
      {
        employeeIds: [seed.employee.id],
        amountPaise: 100000,
        givenOn: "2026-04-01",
      },
      { idempotencyKey: randomUUID() },
    );
    assert.equal(
      noGrant.response.status,
      412,
      JSON.stringify(noGrant.body),
    );
    assert.equal(noGrant.body.error?.code, "STEP_UP_REQUIRED");
    assert.equal(
      await prisma.advance.count(),
      0,
      "a refused advance writes nothing",
    );

    const invalidAmount = await giveAdvance(
      tokens.ADMIN.token,
      {
        employeeIds: [seed.employee.id],
        amountPaise: 0,
        givenOn: "2026-04-01",
      },
      { stepUpGrant: (await issuePinGrant(tokens.ADMIN.token, "giveAdvance")).grant },
    );
    assert.equal(invalidAmount.response.status, 400, JSON.stringify(invalidAmount.body));
    assert.equal(invalidAmount.body.error?.code, "VALIDATION_FAILED");
    assert.ok(
      (invalidAmount.body.error?.fields ?? []).some((field) =>
        field.path.includes("amountPaise"),
      ),
      "the amountPaise field error is reported",
    );

    const invalidEmployees = await giveAdvance(
      tokens.ADMIN.token,
      { employeeIds: [], amountPaise: 100000, givenOn: "2026-04-01" },
      { stepUpGrant: (await issuePinGrant(tokens.ADMIN.token, "giveAdvance")).grant },
    );
    assert.equal(invalidEmployees.response.status, 400, JSON.stringify(invalidEmployees.body));
    assert.equal(invalidEmployees.body.error?.code, "VALIDATION_FAILED");

    const key = randomUUID();
    const grant = (await issuePinGrant(tokens.ADMIN.token, "giveAdvance")).grant;
    const body = {
      employeeIds: [seed.employee.id],
      amountPaise: 150000,
      givenOn: "2026-04-01",
      note: "batch of one",
    };
    const first = await giveAdvance(tokens.ADMIN.token, body, {
      idempotencyKey: key,
      stepUpGrant: grant,
    });
    assert.equal(first.response.status, 200, JSON.stringify(first.body));
    assertValid(validators.success.giveAdvance, first.body, "giveAdvance");
    const firstData = first.body.data as AdvanceDto[];
    assert.equal(firstData.length, 1);
    assert.equal(firstData[0]!.givenPaise, 150000);
    assert.equal(firstData[0]!.outstandingPaise, 150000);
    assert.equal(await prisma.advance.count(), 1);

    // Replay of the same key returns the stored response and writes nothing.
    const replayedGrant = (await issuePinGrant(tokens.ADMIN.token, "giveAdvance")).grant;
    const replayed = await giveAdvance(tokens.ADMIN.token, body, {
      idempotencyKey: key,
      stepUpGrant: replayedGrant,
    });
    assert.equal(replayed.response.status, 200, JSON.stringify(replayed.body));
    assert.deepEqual(
      replayed.body.data,
      first.body.data,
      "a replayed key returns the identical response",
    );
    assert.equal(await prisma.advance.count(), 1, "no second advance row");
    assert.equal(
      await prisma.advance_ledger_entry.count({ where: { entry_type: "GIVEN" } }),
      1,
      "no second ledger entry",
    );

    const conflictingGrant = (await issuePinGrant(tokens.ADMIN.token, "giveAdvance")).grant;
    const conflicting = await giveAdvance(
      tokens.ADMIN.token,
      { ...body, amountPaise: 999999 },
      { idempotencyKey: key, stepUpGrant: conflictingGrant },
    );
    assert.equal(
      conflicting.response.status,
      409,
      JSON.stringify(conflicting.body),
    );
    assert.equal(conflicting.body.error?.code, "IDEMPOTENCY_CONFLICT");
    assert.equal(await prisma.advance.count(), 1, "the conflict writes nothing");
  });
});

test("T32-05 adjustAdvance success, replay, forbidden roles and invalid input", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    await enrollPin(tokens.ADMIN.token);
    const seed = await seedWorkforce(prisma, orgId);

    const grant = (await issuePinGrant(tokens.ADMIN.token, "giveAdvance")).grant;
    const given = await giveAdvance(
      tokens.ADMIN.token,
      {
        employeeIds: [seed.employee.id],
        amountPaise: 500000,
        givenOn: "2026-04-01",
        note: "to be adjusted",
      },
      { stepUpGrant: grant },
    );
    assert.equal(given.response.status, 200, JSON.stringify(given.body));
    const advance = (given.body.data as AdvanceDto[])[0]!;

    for (const role of ["SUPERVISOR", "EMPLOYEE", "VIEWER"] as const) {
      const denied = await adjustAdvance(tokens[role].token, advance.id, {
        deltaPaise: -100000,
        note: "waive part",
      });
      assert.equal(
        denied.response.status,
        403,
        `${role} is refused: ${JSON.stringify(denied.body)}`,
      );
      assert.equal(denied.body.error?.code, "FORBIDDEN");
    }

    const noGrant = await adjustAdvance(
      tokens.ADMIN.token,
      advance.id,
      { deltaPaise: -100000, note: "waive part" },
      { idempotencyKey: randomUUID() },
    );
    assert.equal(noGrant.response.status, 412, JSON.stringify(noGrant.body));
    assert.equal(noGrant.body.error?.code, "STEP_UP_REQUIRED");

    const invalidDelta = await adjustAdvance(
      tokens.ADMIN.token,
      advance.id,
      { deltaPaise: 0, note: "no change" },
      {
        stepUpGrant: (
          await issuePinGrant(tokens.ADMIN.token, "adjustAdvance", advance.id)
        ).grant,
      },
    );
    assert.equal(invalidDelta.response.status, 400, JSON.stringify(invalidDelta.body));
    assert.equal(invalidDelta.body.error?.code, "VALIDATION_FAILED");
    assert.ok(
      (invalidDelta.body.error?.fields ?? []).some((field) =>
        field.path.includes("deltaPaise"),
      ),
      "the deltaPaise field error is reported",
    );

    const missingNote = await adjustAdvance(
      tokens.ADMIN.token,
      advance.id,
      { deltaPaise: -100000 },
      {
        stepUpGrant: (
          await issuePinGrant(tokens.ADMIN.token, "adjustAdvance", advance.id)
        ).grant,
      },
    );
    assert.equal(missingNote.response.status, 400, JSON.stringify(missingNote.body));

    const unknownId = randomUUID();
    const unknown = await adjustAdvance(
      tokens.ADMIN.token,
      unknownId,
      { deltaPaise: -100000, note: "nowhere" },
      { idempotencyKey: randomUUID() },
    );
    assert.equal(unknown.response.status, 404, JSON.stringify(unknown.body));
    assert.equal(unknown.body.error?.code, "NOT_FOUND");

    const key = randomUUID();
    const body = { deltaPaise: -100000, note: "overpaid guard, waive part" };
    const first = await adjustAdvance(tokens.ADMIN.token, advance.id, body, {
      idempotencyKey: key,
      stepUpGrant: (
        await issuePinGrant(tokens.ADMIN.token, "adjustAdvance", advance.id)
      ).grant,
    });
    assert.equal(first.response.status, 200, JSON.stringify(first.body));
    assertValid(validators.success.adjustAdvance, first.body, "adjustAdvance");
    const adjusted = first.body.data as AdvanceDto;
    assert.equal(adjusted.outstandingPaise, 400000, "500000 - 100000");
    assert.equal(adjusted.repaidPaise, 100000);

    const replayed = await adjustAdvance(tokens.ADMIN.token, advance.id, body, {
      idempotencyKey: key,
      stepUpGrant: (
        await issuePinGrant(tokens.ADMIN.token, "adjustAdvance", advance.id)
      ).grant,
    });
    assert.equal(replayed.response.status, 200, JSON.stringify(replayed.body));
    assert.deepEqual(replayed.body.data, first.body.data);
    assert.equal(
      await prisma.advance_ledger_entry.count({
        where: { advance_id: advance.id, entry_type: { not: "GIVEN" } },
      }),
      1,
      "the replay appends no second adjustment entry",
    );

    const topUp = await adjustAdvance(tokens.ADMIN.token, advance.id, {
      deltaPaise: 25000,
      note: "correction upward",
    }, {
      stepUpGrant: (
        await issuePinGrant(tokens.ADMIN.token, "adjustAdvance", advance.id)
      ).grant,
    });
    assert.equal(topUp.response.status, 200, JSON.stringify(topUp.body));
    assert.equal(
      (topUp.body.data as AdvanceDto).outstandingPaise,
      425000,
      "a positive delta increases what is owed",
    );
  });
});

test("T32-06 listMyAdvances returns only the caller's own advances", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    await enrollPin(tokens.ADMIN.token);
    const first = await seedWorkforce(prisma, orgId, { weeklyOffDays: [] });
    const second = await seedWorkforce(prisma, orgId, { weeklyOffDays: [] });

    const firstGrant = (await issuePinGrant(tokens.ADMIN.token, "giveAdvance")).grant;
    const givenFirst = await giveAdvance(
      tokens.ADMIN.token,
      {
        employeeIds: [first.employee.id],
        amountPaise: 100000,
        givenOn: "2026-04-01",
      },
      { stepUpGrant: firstGrant },
    );
    assert.equal(givenFirst.response.status, 200, JSON.stringify(givenFirst.body));
    const secondGrant = (await issuePinGrant(tokens.ADMIN.token, "giveAdvance")).grant;
    const givenSecond = await giveAdvance(
      tokens.ADMIN.token,
      {
        employeeIds: [second.employee.id],
        amountPaise: 200000,
        givenOn: "2026-04-02",
      },
      { stepUpGrant: secondGrant },
    );
    assert.equal(givenSecond.response.status, 200, JSON.stringify(givenSecond.body));

    const firstToken = await loginUser(first.employee);
    const secondToken = await loginUser(second.employee);

    const mine = await listMyAdvances(firstToken);
    assert.equal(mine.response.status, 200, JSON.stringify(mine.body));
    assertValid(
      validators.success.listMyAdvances,
      mine.body,
      "listMyAdvances",
    );
    const myRows = mine.body.data as AdvanceDto[];
    assert.equal(myRows.length, 1, "only the caller's own advance");
    assert.equal(myRows[0]!.employeeId, first.employee.id);
    assert.equal(myRows[0]!.givenPaise, 100000);
    assert.equal(myRows[0]!.outstandingPaise, 100000);

    const theirs = await listMyAdvances(secondToken);
    assert.equal(theirs.response.status, 200, JSON.stringify(theirs.body));
    const theirRows = theirs.body.data as AdvanceDto[];
    assert.equal(theirRows.length, 1, "the other employee sees only theirs");
    assert.equal(theirRows[0]!.employeeId, second.employee.id);
    assert.equal(theirRows[0]!.givenPaise, 200000);

    // The employee cannot page into someone else's money with a cursor.
    const paged = await listMyAdvances(firstToken, "?limit=1");
    assert.equal(paged.response.status, 200, JSON.stringify(paged.body));
    for (const row of paged.body.data as AdvanceDto[]) {
      assert.equal(row.employeeId, first.employee.id);
    }

    for (const role of ["ADMIN", "SUPER_ADMIN", "SUPERVISOR", "VIEWER"] as const) {
      const denied = await listMyAdvances(tokens[role].token);
      assert.equal(
        denied.response.status,
        403,
        `${role} cannot call the self endpoint: ${JSON.stringify(denied.body)}`,
      );
      assert.equal(denied.body.error?.code, "FORBIDDEN");
    }
  });
});

test("T32-07 listAdvances and listRecoveries are admin-only and org-scoped", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    await enrollPin(tokens.ADMIN.token);
    const seed = await seedWorkforce(prisma, orgId);

    const grant = (await issuePinGrant(tokens.ADMIN.token, "giveAdvance")).grant;
    const given = await giveAdvance(
      tokens.ADMIN.token,
      {
        employeeIds: [seed.employee.id],
        amountPaise: 100000,
        givenOn: "2026-04-01",
      },
      { stepUpGrant: grant },
    );
    assert.equal(given.response.status, 200, JSON.stringify(given.body));

    const recoveryGrant = (await issuePinGrant(tokens.ADMIN.token, "createRecovery")).grant;
    const recovery = await createRecovery(
      tokens.ADMIN.token,
      {
        employeeId: seed.employee.id,
        category: "Uniform",
        amountPaise: 50000,
        effectiveDate: "2026-04-01",
        reason: "Approved recovery",
      },
      { stepUpGrant: recoveryGrant },
    );
    assert.equal(recovery.response.status, 200, JSON.stringify(recovery.body));

    // Another organisation's money must never appear in these lists.
    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T32 Other ${otherOrgId}` },
    });
    const otherEmployee = await createUser(prisma, otherOrgId, "EMPLOYEE");
    await prisma.advance.create({
      data: {
        org_id: otherOrgId,
        employee_id: otherEmployee.id,
        amount_paise: BigInt(777000),
        given_on: dateOnly("2026-04-01"),
        created_by: otherEmployee.id,
      },
    });
    await prisma.expense_recovery.create({
      data: {
        employee_id: otherEmployee.id,
        category: "Uniform",
        amount_paise: BigInt(666000),
        effective_date: dateOnly("2026-04-01"),
        reason: "Other organisation's recovery",
        approved_by: otherEmployee.id,
      },
    });

    for (const role of ["ADMIN", "SUPER_ADMIN"] as const) {
      const advances = await listAdvances(tokens[role].token);
      assert.equal(
        advances.response.status,
        200,
        `${role} can list advances: ${JSON.stringify(advances.body)}`,
      );
      assertValid(
        validators.success.listAdvances,
        advances.body,
        `listAdvances ${role}`,
      );
      const rows = advances.body.data as AdvanceDto[];
      assert.equal(rows.length, 1, "only this organisation's advance");
      assert.equal(rows[0]!.outstandingPaise, 100000);

      const recoveries = await listRecoveries(tokens[role].token);
      assert.equal(recoveries.response.status, 200, JSON.stringify(recoveries.body));
      assertValid(
        validators.success.listRecoveries,
        recoveries.body,
        `listRecoveries ${role}`,
      );
      const recoveryRows = recoveries.body.data as RecoveryDto[];
      assert.equal(recoveryRows.length, 1, "only this organisation's recovery");
      assert.equal(recoveryRows[0]!.amountPaise, 50000);
    }

    for (const role of ["SUPERVISOR", "EMPLOYEE", "VIEWER"] as const) {
      const deniedAdvances = await listAdvances(tokens[role].token);
      assert.equal(
        deniedAdvances.response.status,
        403,
        `${role} cannot list advances: ${JSON.stringify(deniedAdvances.body)}`,
      );
      assert.equal(deniedAdvances.body.error?.code, "FORBIDDEN");
      const deniedRecoveries = await listRecoveries(tokens[role].token);
      assert.equal(deniedRecoveries.response.status, 403);
      assert.equal(deniedRecoveries.body.error?.code, "FORBIDDEN");
    }

    const mine = await listMyAdvances(tokens.EMPLOYEE.token);
    assert.equal(mine.response.status, 200, JSON.stringify(mine.body));
    assertValid(
      validators.success.listMyAdvances,
      mine.body,
      "listMyAdvances",
    );
    const myRows = mine.body.data as AdvanceDto[];
    assert.equal(myRows.length, 0, "the admin's seed employee has no advance of their own");
  });
});

test("T32-08 createRecovery success, replay, forbidden roles and invalid input", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    await enrollPin(tokens.ADMIN.token);
    const seed = await seedWorkforce(prisma, orgId);

    for (const role of ["SUPERVISOR", "EMPLOYEE", "VIEWER"] as const) {
      const denied = await createRecovery(tokens[role].token, {
        employeeId: seed.employee.id,
        category: "Uniform",
        amountPaise: 50000,
        effectiveDate: "2026-04-01",
        reason: "Not allowed",
      });
      assert.equal(
        denied.response.status,
        403,
        `${role} is refused: ${JSON.stringify(denied.body)}`,
      );
      assert.equal(denied.body.error?.code, "FORBIDDEN");
    }

    const noGrant = await createRecovery(
      tokens.ADMIN.token,
      {
        employeeId: seed.employee.id,
        category: "Uniform",
        amountPaise: 50000,
        effectiveDate: "2026-04-01",
        reason: "No step-up",
      },
      { idempotencyKey: randomUUID() },
    );
    assert.equal(noGrant.response.status, 412, JSON.stringify(noGrant.body));
    assert.equal(noGrant.body.error?.code, "STEP_UP_REQUIRED");
    assert.equal(await prisma.expense_recovery.count(), 0);

    const invalidAmount = await createRecovery(
      tokens.ADMIN.token,
      {
        employeeId: seed.employee.id,
        category: "Uniform",
        amountPaise: 0,
        effectiveDate: "2026-04-01",
        reason: "Zero",
      },
      { stepUpGrant: (await issuePinGrant(tokens.ADMIN.token, "createRecovery")).grant },
    );
    assert.equal(invalidAmount.response.status, 400, JSON.stringify(invalidAmount.body));
    assert.equal(invalidAmount.body.error?.code, "VALIDATION_FAILED");
    assert.ok(
      (invalidAmount.body.error?.fields ?? []).some((field) =>
        field.path.includes("amountPaise"),
      ),
      "the amountPaise field error is reported",
    );

    const missingReason = await createRecovery(
      tokens.ADMIN.token,
      {
        employeeId: seed.employee.id,
        category: "Uniform",
        amountPaise: 50000,
        effectiveDate: "2026-04-01",
      },
      { stepUpGrant: (await issuePinGrant(tokens.ADMIN.token, "createRecovery")).grant },
    );
    assert.equal(missingReason.response.status, 400, JSON.stringify(missingReason.body));

    const key = randomUUID();
    const body = {
      employeeId: seed.employee.id,
      category: "Damage to kit",
      amountPaise: 75000,
      effectiveDate: "2026-04-01",
      reason: "Approved by payroll admin",
    };
    const first = await createRecovery(tokens.ADMIN.token, body, {
      idempotencyKey: key,
      stepUpGrant: (await issuePinGrant(tokens.ADMIN.token, "createRecovery")).grant,
    });
    assert.equal(first.response.status, 200, JSON.stringify(first.body));
    assertValid(validators.success.createRecovery, first.body, "createRecovery");
    const created = first.body.data as RecoveryDto;
    assert.equal(created.amountPaise, 75000);
    assert.equal(created.status, "APPROVED");
    assert.equal(created.employeeId, seed.employee.id);
    assert.equal(await prisma.expense_recovery.count(), 1);

    const replayed = await createRecovery(tokens.ADMIN.token, body, {
      idempotencyKey: key,
      stepUpGrant: (await issuePinGrant(tokens.ADMIN.token, "createRecovery")).grant,
    });
    assert.equal(replayed.response.status, 200, JSON.stringify(replayed.body));
    assert.deepEqual(replayed.body.data, first.body.data);
    assert.equal(
      await prisma.expense_recovery.count(),
      1,
      "the replay appends no second recovery row",
    );

    const conflicting = await createRecovery(
      tokens.ADMIN.token,
      { ...body, amountPaise: 100000 },
      {
        idempotencyKey: key,
        stepUpGrant: (await issuePinGrant(tokens.ADMIN.token, "createRecovery")).grant,
      },
    );
    assert.equal(
      conflicting.response.status,
      409,
      JSON.stringify(conflicting.body),
    );
    assert.equal(conflicting.body.error?.code, "IDEMPOTENCY_CONFLICT");
    assert.equal(await prisma.expense_recovery.count(), 1);
  });
});

test("T32-09 cross-organisation identifiers return 404", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    await enrollPin(tokens.ADMIN.token);

    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T32 Other ${otherOrgId}` },
    });
    const otherEmployee = await createUser(prisma, otherOrgId, "EMPLOYEE");
    const otherAdvance = await prisma.advance.create({
      data: {
        org_id: otherOrgId,
        employee_id: otherEmployee.id,
        amount_paise: BigInt(500000),
        given_on: dateOnly("2026-04-01"),
        created_by: otherEmployee.id,
      },
    });

    const adjust = await adjustAdvance(
      tokens.ADMIN.token,
      otherAdvance.id,
      { deltaPaise: -100000, note: "another organisation's advance" },
      { idempotencyKey: randomUUID() },
    );
    assert.equal(adjust.response.status, 404, JSON.stringify(adjust.body));
    assert.equal(adjust.body.error?.code, "NOT_FOUND");

    const recovery = await createRecovery(
      tokens.ADMIN.token,
      {
        employeeId: otherEmployee.id,
        category: "Uniform",
        amountPaise: 50000,
        effectiveDate: "2026-04-01",
        reason: "another organisation's employee",
      },
      { idempotencyKey: randomUUID() },
    );
    assert.equal(recovery.response.status, 404, JSON.stringify(recovery.body));
    assert.equal(recovery.body.error?.code, "NOT_FOUND");
    assert.equal(
      await prisma.expense_recovery.count(),
      0,
      "nothing was written for the foreign employee",
    );
  });
});

test("T32-10 lock moves the draft recovery into the ledger", async () => {
  const fx05 = fixture("FX-05");
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    await enrollPin(token);
    const seed = await seedWorkforce(prisma, orgId);
    const feb = await seedFx01Days(prisma, orgId, seed, admin.id, "2026-02-02");
    const mar = await seedFx01Days(prisma, orgId, seed, admin.id, "2026-03-02");

    const grant = (await issuePinGrant(token, "giveAdvance")).grant;
    const given = await giveAdvance(
      token,
      {
        employeeIds: [seed.employee.id],
        amountPaise: 500000,
        givenOn: "2026-01-31",
        note: "settled from the pay run",
      },
      { stepUpGrant: grant },
    );
    assert.equal(given.response.status, 200, JSON.stringify(given.body));
    const advance = (given.body.data as AdvanceDto[])[0]!;

    const drafted = await draftRun(token, {
      periodStart: feb.periodStart,
      periodEnd: feb.periodEnd,
    });
    assert.equal(drafted.response.status, 200, JSON.stringify(drafted.body));
    const run = drafted.body.data as PayRunDto;
    assert.equal(run.lines[0]!.netPaise, fx05.expected.netPaise);

    const lockGrant = await issuePinGrant(token, "lockPayRun", run.id);
    const locked = await lockRun(
      token,
      run.id,
      { version: run.version, acknowledgeUnmarked: false },
      { stepUpGrant: lockGrant.grant },
    );
    assert.equal(locked.response.status, 200, JSON.stringify(locked.body));
    assertValid(validators.success.lockPayRun, locked.body, "lockPayRun");

    const ledgerRows = await prisma.advance_ledger_entry.findMany({
      where: { advance_id: advance.id },
      orderBy: { created_at: "asc" },
    });
    assert.equal(ledgerRows.length, 2, "GIVEN plus exactly one RECOVERY");
    const recoveryRow = ledgerRows.find((row) => row.entry_type === "RECOVERY");
    assert.ok(recoveryRow, "locking writes the RECOVERY ledger entry");
    assert.equal(
      recoveryRow!.delta_paise,
      BigInt(-fx05.expected.recoveryPaise),
      "the ledger records the recovered amount as a negative delta",
    );
    const line = await prisma.pay_line.findFirstOrThrow({
      where: { pay_run_id: run.id },
    });
    assert.equal(
      recoveryRow!.pay_line_id,
      line.id,
      "the ledger entry points at the pay line it was collected through",
    );

    // The ledger is now the balance source: the locked run's item is no
    // longer a pending claim, so nothing is subtracted twice.
    const afterLock = await listAdvances(token);
    assert.equal(afterLock.response.status, 200, JSON.stringify(afterLock.body));
    assert.equal(
      advanceFor(afterLock.body.data as AdvanceDto[], seed.employee.id)
        .outstandingPaise,
      fx05.expected.outstandingAfterPaise,
      "outstanding after lock equals FX-05 outstandingAfterPaise",
    );

    const next = await draftRun(token, {
      periodStart: mar.periodStart,
      periodEnd: mar.periodEnd,
    });
    assert.equal(next.response.status, 200, JSON.stringify(next.body));
    const nextRun = next.body.data as PayRunDto;
    assert.equal(
      recoveryTotal(nextRun, "ADVANCE_RECOVERY"),
      fx05.expected.outstandingAfterPaise,
      "the next run collects only what is still outstanding",
    );

    const listed = await listAdvances(token);
    assert.equal(listed.response.status, 200, JSON.stringify(listed.body));
    assert.equal(
      advanceFor(listed.body.data as AdvanceDto[], seed.employee.id)
        .outstandingPaise,
      0,
      "the ledger ends at zero without double counting",
    );
  });
});

after(async () => {
  await disconnectTargetPrisma();
});
