import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import test, { after, before } from "node:test";

import bcrypt from "bcryptjs";

import { PATCH as correctDay } from "../src/app/api/mobile/v1/attendance/days/[id]/route";
import { POST as login } from "../src/app/api/mobile/v1/auth/login/route";
import { POST as setPin } from "../src/app/api/mobile/v1/me/step-up/pin/route";
import { POST as stepUpVerify } from "../src/app/api/mobile/v1/me/step-up/verify/route";
import { POST as exportPayroll } from "../src/app/api/mobile/v1/payroll/export/route";
import { GET as getPayrollSummary } from "../src/app/api/mobile/v1/payroll/summary/route";
import { GET as getPayRun } from "../src/app/api/mobile/v1/payroll/runs/[id]/route";
import { POST as lockPayRun } from "../src/app/api/mobile/v1/payroll/runs/[id]/lock/route";
import { POST as voidPayRun } from "../src/app/api/mobile/v1/payroll/runs/[id]/void/route";
import { GET as listPayRuns, POST as draftPayRun } from "../src/app/api/mobile/v1/payroll/runs/route";
import { getFileStorage } from "../src/server/domain/files/storage";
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
const BUCKET = "t30-private-bucket";

process.env.AUTH_SECRET ??= "t30-test-secret-0123456789abcdef";

const ROLES = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "EMPLOYEE",
  "VIEWER",
] as const;
type TestRole = (typeof ROLES)[number];

type StoredObject = { body: Buffer; contentType: string | null };
const storedObjects = new Map<string, StoredObject>();
let storageServer: ReturnType<typeof createServer> | null = null;

function readBody(request: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

function handleStorage(
  request: IncomingMessage,
  response: ServerResponse,
  body: Buffer,
) {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0] !== BUCKET || parts.length < 2) {
    response.writeHead(404).end();
    return;
  }
  const key = parts.slice(1).map(decodeURIComponent).join("/");
  if (url.searchParams.get("X-Amz-Signature") === null) {
    response.writeHead(403).end("unsigned");
    return;
  }
  if (request.method === "PUT") {
    storedObjects.set(key, {
      body,
      contentType: request.headers["content-type"] ?? null,
    });
    response.writeHead(200).end();
    return;
  }
  const stored = storedObjects.get(key);
  if (!stored) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, {
    "content-type": stored.contentType ?? "application/octet-stream",
    "content-length": String(stored.body.length),
  });
  if (request.method === "HEAD") {
    response.end();
    return;
  }
  response.end(stored.body);
}

before(async () => {
  storageServer = createServer((request, response) => {
    void readBody(request).then((body) => handleStorage(request, response, body));
  });
  await new Promise<void>((resolve) => {
    storageServer!.listen(0, "127.0.0.1", () => resolve());
  });
  const address = storageServer.address();
  if (!address || typeof address === "string") {
    throw new Error("storage test server did not bind a port");
  }
  process.env.FILE_STORAGE_ENDPOINT = `http://127.0.0.1:${address.port}`;
  process.env.FILE_STORAGE_BUCKET = BUCKET;
  process.env.FILE_STORAGE_REGION = "ap-south-1";
  process.env.FILE_STORAGE_ACCESS_KEY_ID = "t30-access-key";
  process.env.FILE_STORAGE_SECRET_ACCESS_KEY = "t30-secret-key";
});

after(async () => {
  await disconnectTargetPrisma();
  if (storageServer) {
    await new Promise<void>((resolve, reject) => {
      storageServer!.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

function requireAdminUrl(): string {
  if (!adminUrl) {
    throw new Error(
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T30 tests",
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
  const name = `erp_t30_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
      data: { id: orgId, name: `T30 Organization ${orgId}` },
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
  const email = `t30-${id}@example.test`;
  const password = "Password123!";
  const name = fullName ?? `T30 ${role}`;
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
      getPayrollSummary: success("/payroll/summary", "get"),
      exportPayroll: success("/payroll/export", "post"),
      listPayRuns: success("/payroll/runs", "get"),
      draftPayRun: success("/payroll/runs", "post"),
      getPayRun: success("/payroll/runs/{id}", "get"),
      lockPayRun: success("/payroll/runs/{id}/lock", "post"),
      voidPayRun: success("/payroll/runs/{id}/void", "post"),
      correctDay: success("/attendance/days/{id}", "patch"),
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
    meta?: { hasMore?: boolean; nextCursor?: string; policyVersion?: string };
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
  name = "T30 Site",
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
      code: `T30_${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`,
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
    supervisorId?: string;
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
      supervisor_id: input.supervisorId ?? null,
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
    version?: number;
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
      // The schema forbids a night allowance on a day shift, and rules.ts
      // ignores one anyway, so day shifts store zero.
      night_allowance_paise: BigInt(
        input.isNightShift ? (input.nightAllowancePaise ?? 10000) : 0,
      ),
      other_allowance_paise: BigInt(input.otherAllowancePaise ?? 5000),
      marked_by_id: input.markedById,
      mark_source: "WEB",
      version: input.version ?? 1,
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

type FileRef = { fileId: string; status: "PENDING" | "READY" };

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

async function listRuns(
  token: string,
  query = "",
): Promise<ApiResult> {
  return invoke(
    listPayRuns as Handler,
    makeRequest("GET", `/payroll/runs${query}`, { token }),
  );
}

async function fetchRun(token: string, runId: string): Promise<ApiResult> {
  return invoke(
    getPayRun as Handler,
    makeRequest("GET", `/payroll/runs/${runId}`, { token }),
    { id: runId },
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

async function voidRun(
  token: string,
  runId: string,
  body: unknown,
  options: { idempotencyKey?: string; stepUpGrant?: string } = {},
): Promise<ApiResult> {
  return invoke(
    voidPayRun as Handler,
    makeRequest("POST", `/payroll/runs/${runId}/void`, {
      token,
      body,
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
      stepUpGrant: options.stepUpGrant,
    }),
    { id: runId },
  );
}

async function fetchSummary(
  token: string,
  query: string,
): Promise<ApiResult> {
  return invoke(
    getPayrollSummary as Handler,
    makeRequest("GET", `/payroll/summary?${query}`, { token }),
  );
}

async function postExport(
  token: string,
  body: unknown,
  idempotencyKey = randomUUID(),
): Promise<ApiResult> {
  return invoke(
    exportPayroll as Handler,
    makeRequest("POST", "/payroll/export", { token, body, idempotencyKey }),
  );
}

async function patchDay(
  token: string,
  dayId: string,
  body: unknown,
  options: { idempotencyKey?: string; stepUpGrant?: string } = {},
): Promise<ApiResult> {
  return invoke(
    correctDay as Handler,
    makeRequest("PATCH", `/attendance/days/${dayId}`, {
      token,
      body,
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
      stepUpGrant: options.stepUpGrant,
    }),
    { id: dayId },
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

/**
 * Minimal RFC 4180 parser: quoted fields, embedded commas and newlines,
 * CRLF or LF record separators.
 */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  const pushField = () => {
    row.push(field);
    field = "";
  };
  const pushRow = () => {
    pushField();
    rows.push(row);
    row = [];
  };
  while (i < text.length) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += char;
      i += 1;
      continue;
    }
    if (char === '"' && field === "") {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (char === ",") {
      pushField();
      i += 1;
      continue;
    }
    if (char === "\r" && text[i + 1] === "\n") {
      pushRow();
      i += 2;
      continue;
    }
    if (char === "\n") {
      pushRow();
      i += 1;
      continue;
    }
    field += char;
    i += 1;
  }
  if (field !== "" || row.length > 0) {
    pushRow();
  }
  return rows;
}

const CSV_COLUMNS = [
  "employeeId",
  "name",
  "payableDays",
  "grossPaise",
  "netPaise",
  "status",
] as const;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function liveItemsForDay(
  prisma: TestPrisma,
  dayId: string,
): Promise<Array<{ id: string; kind: string; amount_paise: bigint; pay_run_id: string }>> {
  return prisma.pay_line_item.findMany({
    where: { attendance_day_id: dayId, voided_at: null },
    select: {
      id: true,
      kind: true,
      amount_paise: true,
      pay_line: { select: { pay_run_id: true } },
    },
    orderBy: { id: "asc" },
  }).then((rows) =>
    rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      amount_paise: row.amount_paise,
      pay_run_id: row.pay_line!.pay_run_id,
    })),
  );
}

test("T30-01 FX-01 through the API", async () => {
  const fx = fixture("FX-01");
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    const seed = await seedWorkforce(prisma, orgId);

    const statuses = fx.input.days as string[];
    const startDate = "2026-02-02";
    const dates = statuses.map((_, index) => addDays(startDate, index));
    for (const [index, status] of statuses.entries()) {
      await createDay(prisma, orgId, {
        employeeId: seed.employee.id,
        placementId: seed.placement.id,
        date: dates[index]!,
        markedById: admin.id,
        status,
        isNightShift: fx.input.nightShift as boolean,
        costRatePaise: fx.input.costRatePaise as number,
        nightAllowancePaise: fx.input.nightAllowancePaise as number,
        otherAllowancePaise: fx.input.otherAllowancePaise as number,
      });
    }

    const drafted = await draftRun(token, {
      periodStart: dates[0],
      periodEnd: dates[dates.length - 1],
    });
    assert.equal(drafted.response.status, 200, JSON.stringify(drafted.body));
    assertValid(validators.success.draftPayRun, drafted.body, "draftPayRun");

    const run = drafted.body.data as PayRunDto;
    assert.equal(run.status, "DRAFT");
    assert.equal(run.periodStart, dates[0]);
    assert.equal(run.periodEnd, dates[dates.length - 1]);
    assert.equal(run.lines.length, 1, "one line per person");
    assert.equal(run.unmarkedDays, 0, "every expected day is marked");
    assert.ok(run.policyVersion.length > 0, "policyVersion is reported");

    const line = run.lines[0]!;
    assert.equal(line.employeeId, seed.employee.id);
    assert.equal(line.name, seed.employee.fullName);
    assert.equal(
      line.grossPaise,
      fx.expected.payGrossPaise,
      "FX-01 payGrossPaise through the API",
    );
    assert.equal(line.netPaise, fx.expected.payGrossPaise);
    assert.equal(
      line.payableDays,
      10 + 2 * 0.5 + 1,
      "payable days = 10 PRESENT + 2 HALF_DAY + 1 WFH",
    );
    assert.equal(
      line.items.length,
      statuses.length,
      "every considered day is claimed with an item",
    );
    assert.equal(
      line.items.filter((item) => item.amountPaise === 0).length,
      1,
      "the ABSENT day is claimed with a zero-amount item",
    );
    assert.equal(
      line.items.reduce((total, item) => total + item.amountPaise, 0),
      fx.expected.payGrossPaise,
      "items sum to the line gross",
    );
    assert.deepEqual(
      line.items.map((item) => item.workDate).sort(),
      [...dates].sort(),
      "each item carries its work date",
    );

    const fetched = await fetchRun(token, run.id);
    assert.equal(fetched.response.status, 200, JSON.stringify(fetched.body));
    assertValid(validators.success.getPayRun, fetched.body, "getPayRun");
    assert.deepEqual(
      (fetched.body.data as PayRunDto).lines,
      [line],
      "getPayRun returns the drafted line unchanged",
    );

    const storedLine = await prisma.pay_line.findFirstOrThrow({
      where: { pay_run_id: run.id },
    });
    assert.equal(storedLine.gross_paise, BigInt(fx.expected.payGrossPaise));
    assert.equal(storedLine.net_paise, BigInt(fx.expected.payGrossPaise));
    assert.equal(storedLine.status, "PENDING");

    const listed = await listRuns(token);
    assert.equal(listed.response.status, 200, JSON.stringify(listed.body));
    assertValid(validators.success.listPayRuns, listed.body, "listPayRuns");
    assert.equal((listed.body.data as PayRunDto[]).length, 1);
  });
});

test("T30-02 overlapping period refused", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);

    const first = await draftRun(token, {
      periodStart: "2026-01-01",
      periodEnd: "2026-01-31",
    });
    assert.equal(first.response.status, 200, JSON.stringify(first.body));
    const runA = first.body.data as PayRunDto;
    assert.equal(runA.version, 1);

    const overlapping = await draftRun(token, {
      periodStart: "2026-01-15",
      periodEnd: "2026-02-15",
    });
    assert.equal(
      overlapping.response.status,
      409,
      JSON.stringify(overlapping.body),
    );
    assertValid(validators.error, overlapping.body, "overlapping draft");
    assert.equal(overlapping.body.error?.code, "CONFLICT");

    const repeated = await draftRun(token, {
      periodStart: "2026-01-01",
      periodEnd: "2026-01-31",
    });
    assert.equal(repeated.response.status, 200, JSON.stringify(repeated.body));
    const recalculated = repeated.body.data as PayRunDto;
    assert.equal(recalculated.id, runA.id, "same period recalculates the run");
    assert.equal(recalculated.version, 2, "recalculation bumps the version");
    assert.equal(await prisma.pay_run.count(), 1, "no second run is created");

    await enrollPin(token);
    const { grant } = await issuePinGrant(token, "lockPayRun", runA.id);
    const locked = await lockRun(token, runA.id, {
      version: 2,
      acknowledgeUnmarked: true,
    }, { stepUpGrant: grant });
    assert.equal(locked.response.status, 200, JSON.stringify(locked.body));
    assertValid(validators.success.lockPayRun, locked.body, "lockPayRun");
    assert.equal((locked.body.data as PayRunDto).status, "LOCKED");

    const afterLock = await draftRun(token, {
      periodStart: "2026-02-01",
      periodEnd: "2026-02-28",
    });
    assert.equal(afterLock.response.status, 200, JSON.stringify(afterLock.body));

    const blocked = await draftRun(token, {
      periodStart: "2026-01-20",
      periodEnd: "2026-01-25",
    });
    assert.equal(blocked.response.status, 409, JSON.stringify(blocked.body));
    assert.equal(blocked.body.error?.code, "CONFLICT");

    const listed = await listRuns(token);
    assert.equal((listed.body.data as PayRunDto[]).length, 2);
  });
});

test("T30-03 late-marked day is picked up once", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    const seed = await seedWorkforce(prisma, orgId);

    const lateDate = "2026-02-09";
    const periodStart = "2026-02-02";
    const periodEnd = "2026-02-15";
    const dates: string[] = [];
    for (let date = periodStart; date <= periodEnd; date = addDays(date, 1)) {
      dates.push(date);
      if (date !== lateDate) {
        await createDay(prisma, orgId, {
          employeeId: seed.employee.id,
          placementId: seed.placement.id,
          date,
          markedById: admin.id,
          status: "PRESENT",
        });
      }
    }

    const first = await draftRun(token, { periodStart, periodEnd });
    assert.equal(first.response.status, 200, JSON.stringify(first.body));
    const run = first.body.data as PayRunDto;
    assert.equal(run.lines[0]!.items.length, dates.length - 1);
    assert.equal(run.unmarkedDays, 1, "the unmarked day is reported");

    const lateDay = await createDay(prisma, orgId, {
      employeeId: seed.employee.id,
      placementId: seed.placement.id,
      date: lateDate,
      markedById: admin.id,
      status: "PRESENT",
    });

    const second = await draftRun(token, { periodStart, periodEnd });
    assert.equal(second.response.status, 200, JSON.stringify(second.body));
    const recalculated = second.body.data as PayRunDto;
    assert.equal(recalculated.id, run.id);
    assert.equal(recalculated.lines[0]!.items.length, dates.length);
    assert.equal(recalculated.unmarkedDays, 0);
    assert.equal(
      (await liveItemsForDay(prisma, lateDay.id)).length,
      1,
      "the late day is claimed exactly once",
    );

    const third = await draftRun(token, { periodStart, periodEnd });
    assert.equal(third.response.status, 200, JSON.stringify(third.body));
    assert.equal(
      (third.body.data as PayRunDto).lines[0]!.items.length,
      dates.length,
      "recalculation replaces items instead of appending",
    );
    assert.equal((await liveItemsForDay(prisma, lateDay.id)).length, 1);

    await enrollPin(token);
    const { grant } = await issuePinGrant(token, "lockPayRun", run.id);
    const locked = await lockRun(token, run.id, {
      version: (third.body.data as PayRunDto).version,
      acknowledgeUnmarked: false,
    }, { stepUpGrant: grant });
    assert.equal(locked.response.status, 200, JSON.stringify(locked.body));
    assert.equal((locked.body.data as PayRunDto).unmarkedDays, 0);

    const afterLockDate = "2026-02-20";
    const afterLockDay = await createDay(prisma, orgId, {
      employeeId: seed.employee.id,
      placementId: seed.placement.id,
      date: afterLockDate,
      markedById: admin.id,
      status: "PRESENT",
    });

    const nextRun = await draftRun(token, {
      periodStart: "2026-02-16",
      periodEnd: "2026-02-28",
    });
    assert.equal(nextRun.response.status, 200, JSON.stringify(nextRun.body));
    const runTwo = nextRun.body.data as PayRunDto;
    assert.equal(runTwo.lines.length, 1);
    assert.equal(runTwo.lines[0]!.items.length, 1);
    assert.equal(runTwo.lines[0]!.items[0]!.workDate, afterLockDate);
    assert.equal((await liveItemsForDay(prisma, afterLockDay.id)).length, 1);

    const repeatedNext = await draftRun(token, {
      periodStart: "2026-02-16",
      periodEnd: "2026-02-28",
    });
    assert.equal(repeatedNext.response.status, 200, JSON.stringify(repeatedNext.body));
    assert.equal(
      (repeatedNext.body.data as PayRunDto).lines[0]!.items.length,
      1,
      "a second draft of the next run does not duplicate the day",
    );
    assert.equal((await liveItemsForDay(prisma, afterLockDay.id)).length, 1);
    assert.equal((await liveItemsForDay(prisma, lateDay.id)).length, 1);
  });
});

test("T30-04 FX-06 absent corrected after lock is paid once", async () => {
  const fx = fixture("FX-06");
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    await enrollPin(token);
    const seed = await seedWorkforce(prisma, orgId);

    const correctedDate = "2026-01-15";
    for (let day = 1; day <= 31; day += 1) {
      const date = `2026-01-${String(day).padStart(2, "0")}`;
      await createDay(prisma, orgId, {
        employeeId: seed.employee.id,
        placementId: seed.placement.id,
        date,
        markedById: admin.id,
        status: date === correctedDate ? "ABSENT" : "PRESENT",
        costRatePaise: fx.input.costRatePaise as number,
        otherAllowancePaise: fx.input.otherAllowancePaise as number,
      });
    }

    const first = await draftRun(token, {
      periodStart: "2026-01-01",
      periodEnd: "2026-01-31",
    });
    assert.equal(first.response.status, 200, JSON.stringify(first.body));
    const runOne = first.body.data as PayRunDto;
    assert.equal(runOne.lines.length, 1);
    const absentItem = runOne.lines[0]!.items.find(
      (item) => item.workDate === correctedDate,
    );
    assert.ok(absentItem, "the ABSENT day is claimed");
    assert.equal(absentItem!.amountPaise, 0);

    const lockGrant = await issuePinGrant(token, "lockPayRun", runOne.id);
    const locked = await lockRun(token, runOne.id, {
      version: runOne.version,
      acknowledgeUnmarked: false,
    }, { stepUpGrant: lockGrant.grant });
    assert.equal(locked.response.status, 200, JSON.stringify(locked.body));

    const day = await prisma.attendance_day.findFirstOrThrow({
      where: {
        org_id: orgId,
        work_date: dateOnly(correctedDate),
        employee_id: seed.employee.id,
      },
    });
    const correctGrant = await issuePinGrant(token, "correctDay", day.id);
    const corrected = await patchDay(
      token,
      day.id,
      {
        status: "PRESENT",
        isNightShift: false,
        reason: "Guard signed the attendance register late",
        version: day.version,
      },
      { stepUpGrant: correctGrant.grant },
    );
    assert.equal(corrected.response.status, 200, JSON.stringify(corrected.body));
    assertValid(validators.success.correctDay, corrected.body, "correctDay");
    assert.equal(
      (corrected.body.data as { payEffect: string }).payEffect,
      "NEXT_RUN",
      "a post-lock correction stages its money for the next run",
    );

    const second = await draftRun(token, {
      periodStart: "2026-02-01",
      periodEnd: "2026-02-28",
    });
    assert.equal(second.response.status, 200, JSON.stringify(second.body));
    const runTwo = second.body.data as PayRunDto;
    assert.equal(runTwo.lines.length, 1);
    const adjustments = runTwo.lines[0]!.items.filter(
      (item) => item.kind === "ADJUSTMENT",
    );
    assert.equal(adjustments.length, 1, "one adjustment for the correction");
    assert.equal(
      adjustments[0]!.amountPaise,
      fx.expected.nextRunExtraPaise,
      "FX-06 nextRunExtraPaise through the API",
    );
    assert.equal(adjustments[0]!.workDate, correctedDate);

    const adjustmentRows = await prisma.pay_adjustment.findMany();
    assert.equal(adjustmentRows.length, 1, "one staged adjustment row");
    assert.equal(adjustmentRows[0]!.amount_paise, BigInt(fx.expected.nextRunExtraPaise));
    assert.equal(adjustmentRows[0]!.status, "PENDING");
    const change = await prisma.attendance_change.findFirstOrThrow({
      where: { attendance_day_id: day.id },
    });
    assert.equal(adjustmentRows[0]!.source_change_id, change.id);

    const frozenItem = await prisma.pay_line_item.findFirstOrThrow({
      where: { attendance_day_id: day.id, kind: "BASE_PAY" },
    });
    assert.equal(frozenItem.voided_at, null, "the locked item is untouched");
    assert.equal(frozenItem.amount_paise, BigInt(0), "the locked day stays ABSENT");

    const dayItems = await liveItemsForDay(prisma, day.id);
    const paidOnce = dayItems.filter((item) => item.amount_paise > BigInt(0));
    assert.equal(
      paidOnce.length,
      1,
      "the corrected value is carried by exactly one live item",
    );
    assert.equal(
      dayItems.reduce((total, item) => total + item.amount_paise, BigInt(0)),
      BigInt(fx.expected.nextRunExtraPaise),
      "the day is paid exactly once",
    );
    assert.equal(fx.expected.timesPaid, 1);

    const repeated = await draftRun(token, {
      periodStart: "2026-02-01",
      periodEnd: "2026-02-28",
    });
    assert.equal(repeated.response.status, 200, JSON.stringify(repeated.body));
    const repeatedAdjustments = (repeated.body.data as PayRunDto).lines[0]!.items.filter(
      (item) => item.kind === "ADJUSTMENT",
    );
    assert.equal(repeatedAdjustments.length, 1, "redraft does not duplicate");
    assert.equal(
      repeatedAdjustments[0]!.amountPaise,
      fx.expected.nextRunExtraPaise,
    );
    assert.equal(await prisma.pay_adjustment.count(), 1);
    assert.equal((await liveItemsForDay(prisma, day.id)).filter(
      (item) => item.amount_paise > BigInt(0),
    ).length, 1);
  });
});

test("T30-05 unmarked days block lock without acknowledgement", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    await seedWorkforce(prisma, orgId);
    await enrollPin(token);

    const drafted = await draftRun(token, {
      periodStart: "2026-03-01",
      periodEnd: "2026-03-31",
    });
    assert.equal(drafted.response.status, 200, JSON.stringify(drafted.body));
    const run = drafted.body.data as PayRunDto;
    assert.equal(run.lines.length, 0, "nothing is marked yet");
    assert.equal(run.unmarkedDays, 31, "every March day is expected and unmarked");

    const withoutGrant = await lockRun(token, run.id, {
      version: run.version,
      acknowledgeUnmarked: true,
    });
    assert.equal(
      withoutGrant.response.status,
      412,
      JSON.stringify(withoutGrant.body),
    );
    assertValid(validators.error, withoutGrant.body, "lock without step-up");
    assert.equal(withoutGrant.body.error?.code, "STEP_UP_REQUIRED");

    const deniedGrant = await issuePinGrant(token, "lockPayRun", run.id);
    const unacknowledged = await lockRun(token, run.id, {
      version: run.version,
      acknowledgeUnmarked: false,
    }, { stepUpGrant: deniedGrant.grant });
    assert.equal(
      unacknowledged.response.status,
      422,
      JSON.stringify(unacknowledged.body),
    );
    assertValid(validators.error, unacknowledged.body, "unacknowledged lock");
    assert.equal(unacknowledged.body.error?.code, "BUSINESS_RULE");
    assert.equal(
      unacknowledged.body.error?.details?.code,
      "UNMARKED_DAYS",
      "N-03 reports the unmarked day count",
    );
    assert.equal(unacknowledged.body.error?.details?.unmarkedDays, 31);
    assert.equal(
      (await prisma.pay_run.findUniqueOrThrow({ where: { id: run.id } })).status,
      "DRAFT",
      "a refused lock changes nothing",
    );

    const acknowledgedGrant = await issuePinGrant(token, "lockPayRun", run.id);
    const acknowledged = await lockRun(token, run.id, {
      version: run.version,
      acknowledgeUnmarked: true,
    }, { stepUpGrant: acknowledgedGrant.grant });
    assert.equal(
      acknowledged.response.status,
      200,
      JSON.stringify(acknowledged.body),
    );
    assertValid(validators.success.lockPayRun, acknowledged.body, "lockPayRun");
    assert.equal((acknowledged.body.data as PayRunDto).status, "LOCKED");
  });
});

test("T30-06 role matrix for every operation", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    const admin = tokens.ADMIN;
    const seed = await seedWorkforce(prisma, orgId);
    await createDay(prisma, orgId, {
      employeeId: seed.employee.id,
      placementId: seed.placement.id,
      date: "2026-02-02",
      markedById: admin.id,
      status: "PRESENT",
    });

    const summaryAllowed: TestRole[] = [
      "SUPER_ADMIN",
      "ADMIN",
      "SUPERVISOR",
      "VIEWER",
    ];
    for (const role of summaryAllowed) {
      const allowed = await fetchSummary(tokens[role].token, "month=2026-02");
      assert.equal(
        allowed.response.status,
        200,
        `getPayrollSummary allows ${role}: ${JSON.stringify(allowed.body)}`,
      );
      const exported = await postExport(tokens[role].token, { month: "2026-02" });
      assert.equal(
        exported.response.status,
        200,
        `exportPayroll allows ${role}: ${JSON.stringify(exported.body)}`,
      );
      assertValid(
        validators.success.exportPayroll,
        exported.body,
        `exportPayroll ${role}`,
      );
    }
    const deniedSummary = await fetchSummary(tokens.EMPLOYEE.token, "month=2026-02");
    assert.equal(deniedSummary.response.status, 403, JSON.stringify(deniedSummary.body));
    assertValid(validators.error, deniedSummary.body, "getPayrollSummary EMPLOYEE");
    assert.equal(deniedSummary.body.error?.code, "FORBIDDEN");
    const deniedExport = await postExport(tokens.EMPLOYEE.token, { month: "2026-02" });
    assert.equal(deniedExport.response.status, 403, JSON.stringify(deniedExport.body));
    assert.equal(deniedExport.body.error?.code, "FORBIDDEN");

    const listAllowed: TestRole[] = ["SUPER_ADMIN", "ADMIN"];
    for (const role of listAllowed) {
      const listed = await listRuns(tokens[role].token);
      assert.equal(
        listed.response.status,
        200,
        `listPayRuns allows ${role}: ${JSON.stringify(listed.body)}`,
      );
    }
    for (const role of ["SUPERVISOR", "EMPLOYEE", "VIEWER"] as TestRole[]) {
      const denied = await listRuns(tokens[role].token);
      assert.equal(
        denied.response.status,
        403,
        `listPayRuns denies ${role}: ${JSON.stringify(denied.body)}`,
      );
      assert.equal(denied.body.error?.code, "FORBIDDEN");
    }

    const draftPeriods: Array<{ role: TestRole; periodStart: string; periodEnd: string }> = [
      { role: "SUPER_ADMIN", periodStart: "2026-05-01", periodEnd: "2026-05-31" },
      { role: "ADMIN", periodStart: "2026-06-01", periodEnd: "2026-06-30" },
    ];
    for (const entry of draftPeriods) {
      const drafted = await draftRun(tokens[entry.role].token, {
        periodStart: entry.periodStart,
        periodEnd: entry.periodEnd,
      });
      assert.equal(
        drafted.response.status,
        200,
        `draftPayRun allows ${entry.role}: ${JSON.stringify(drafted.body)}`,
      );
      assertValid(validators.success.draftPayRun, drafted.body, "draftPayRun");
    }
    for (const role of ["SUPERVISOR", "EMPLOYEE", "VIEWER"] as TestRole[]) {
      const denied = await draftRun(tokens[role].token, {
        periodStart: "2026-07-01",
        periodEnd: "2026-07-31",
      });
      assert.equal(
        denied.response.status,
        403,
        `draftPayRun denies ${role}: ${JSON.stringify(denied.body)}`,
      );
      assert.equal(denied.body.error?.code, "FORBIDDEN");
    }

    const target = await draftRun(tokens.SUPER_ADMIN.token, {
      periodStart: "2026-08-01",
      periodEnd: "2026-08-31",
    });
    assert.equal(target.response.status, 200, JSON.stringify(target.body));
    const run = target.body.data as PayRunDto;

    for (const role of listAllowed) {
      const fetched = await fetchRun(tokens[role].token, run.id);
      assert.equal(
        fetched.response.status,
        200,
        `getPayRun allows ${role}: ${JSON.stringify(fetched.body)}`,
      );
      assertValid(validators.success.getPayRun, fetched.body, "getPayRun");
    }
    for (const role of ["SUPERVISOR", "EMPLOYEE", "VIEWER"] as TestRole[]) {
      const denied = await fetchRun(tokens[role].token, run.id);
      assert.equal(
        denied.response.status,
        403,
        `getPayRun denies ${role}: ${JSON.stringify(denied.body)}`,
      );
      assert.equal(denied.body.error?.code, "FORBIDDEN");
    }

    for (const role of listAllowed) {
      const withoutGrant = await lockRun(tokens[role].token, run.id, {
        version: run.version,
        acknowledgeUnmarked: true,
      });
      assert.equal(
        withoutGrant.response.status,
        412,
        `lockPayRun lets ${role} reach step-up: ${JSON.stringify(withoutGrant.body)}`,
      );
      assert.equal(withoutGrant.body.error?.code, "STEP_UP_REQUIRED");
      const voidWithoutGrant = await voidRun(tokens[role].token, run.id, {
        reason: "Role matrix probe",
        version: run.version,
      });
      assert.equal(
        voidWithoutGrant.response.status,
        412,
        `voidPayRun lets ${role} reach step-up: ${JSON.stringify(voidWithoutGrant.body)}`,
      );
      assert.equal(voidWithoutGrant.body.error?.code, "STEP_UP_REQUIRED");
    }
    for (const role of ["SUPERVISOR", "EMPLOYEE", "VIEWER"] as TestRole[]) {
      const deniedLock = await lockRun(tokens[role].token, run.id, {
        version: run.version,
        acknowledgeUnmarked: true,
      });
      assert.equal(
        deniedLock.response.status,
        403,
        `lockPayRun denies ${role}: ${JSON.stringify(deniedLock.body)}`,
      );
      assert.equal(deniedLock.body.error?.code, "FORBIDDEN");
      const deniedVoid = await voidRun(tokens[role].token, run.id, {
        reason: "Role matrix probe",
        version: run.version,
      });
      assert.equal(
        deniedVoid.response.status,
        403,
        `voidPayRun denies ${role}: ${JSON.stringify(deniedVoid.body)}`,
      );
      assert.equal(deniedVoid.body.error?.code, "FORBIDDEN");
    }
  });
});

test("T30-07 idempotent replay returns the stored response", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    await enrollPin(token);

    const draftKey = randomUUID();
    const draftBody = { periodStart: "2026-09-01", periodEnd: "2026-09-30" };
    const first = await draftRun(token, draftBody, draftKey);
    assert.equal(first.response.status, 200, JSON.stringify(first.body));
    const run = first.body.data as PayRunDto;

    const replayed = await draftRun(token, draftBody, draftKey);
    assert.equal(replayed.response.status, 200, JSON.stringify(replayed.body));
    assert.deepEqual(
      replayed.body,
      first.body,
      "a replayed draftPayRun returns the identical response",
    );
    assert.equal(await prisma.pay_run.count(), 1, "one row written");

    const conflicting = await draftRun(
      token,
      { periodStart: "2026-10-01", periodEnd: "2026-10-31" },
      draftKey,
    );
    assert.equal(
      conflicting.response.status,
      409,
      JSON.stringify(conflicting.body),
    );
    assert.equal(conflicting.body.error?.code, "IDEMPOTENCY_CONFLICT");

    const { grant } = await issuePinGrant(token, "lockPayRun", run.id);
    const lockKey = randomUUID();
    const lockBody = { version: 1, acknowledgeUnmarked: true };
    const locked = await lockRun(token, run.id, lockBody, {
      idempotencyKey: lockKey,
      stepUpGrant: grant,
    });
    assert.equal(locked.response.status, 200, JSON.stringify(locked.body));
    const lockReplay = await lockRun(token, run.id, lockBody, {
      idempotencyKey: lockKey,
      stepUpGrant: grant,
    });
    assert.equal(lockReplay.response.status, 200, JSON.stringify(lockReplay.body));
    assert.deepEqual(
      lockReplay.body,
      locked.body,
      "a replayed lockPayRun returns the identical response even though the grant is spent",
    );

    const exportKey = randomUUID();
    const exportBody = { month: "2026-09" };
    const exported = await postExport(token, exportBody, exportKey);
    assert.equal(exported.response.status, 200, JSON.stringify(exported.body));
    assertValid(validators.success.exportPayroll, exported.body, "exportPayroll");
    const exportReplay = await postExport(token, exportBody, exportKey);
    assert.equal(
      exportReplay.response.status,
      200,
      JSON.stringify(exportReplay.body),
    );
    assert.deepEqual(exportReplay.body, exported.body);
    assert.equal(
      await prisma.file_object.count({
        where: { file_name: "payroll-2026-09.csv" },
      }),
      1,
      "a replayed export writes one file row",
    );
  });
});

test("T30-08 stale version returns VERSION_CONFLICT", async () => {
  await withFreshDatabase(async ({ orgId, prisma }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    await enrollPin(token);

    const drafted = await draftRun(token, {
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30",
    });
    assert.equal(drafted.response.status, 200, JSON.stringify(drafted.body));
    const run = drafted.body.data as PayRunDto;
    assert.equal(run.version, 1);

    const staleGrant = await issuePinGrant(token, "lockPayRun", run.id);
    const stale = await lockRun(token, run.id, {
      version: 0,
      acknowledgeUnmarked: true,
    }, { stepUpGrant: staleGrant.grant });
    assert.equal(stale.response.status, 412, JSON.stringify(stale.body));
    assertValid(validators.error, stale.body, "stale lock");
    assert.equal(stale.body.error?.code, "VERSION_CONFLICT");
    assert.equal(
      (stale.body.error?.details?.current as PayRunDto | undefined)?.version,
      1,
      "the conflict reports the current version",
    );

    const recalculated = await draftRun(token, {
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30",
    });
    assert.equal(recalculated.response.status, 200, JSON.stringify(recalculated.body));
    assert.equal((recalculated.body.data as PayRunDto).version, 2);

    const afterRecalcGrant = await issuePinGrant(token, "lockPayRun", run.id);
    const afterRecalc = await lockRun(token, run.id, {
      version: 1,
      acknowledgeUnmarked: true,
    }, { stepUpGrant: afterRecalcGrant.grant });
    assert.equal(afterRecalc.response.status, 412, JSON.stringify(afterRecalc.body));
    assert.equal(afterRecalc.body.error?.code, "VERSION_CONFLICT");

    const freshGrant = await issuePinGrant(token, "lockPayRun", run.id);
    const locked = await lockRun(token, run.id, {
      version: 2,
      acknowledgeUnmarked: true,
    }, { stepUpGrant: freshGrant.grant });
    assert.equal(locked.response.status, 200, JSON.stringify(locked.body));
    assert.equal((locked.body.data as PayRunDto).status, "LOCKED");
    assert.equal((locked.body.data as PayRunDto).version, 3);
  });
});

test("T30-09 void marks items voided in the same transaction", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    await enrollPin(token);
    const seed = await seedWorkforce(prisma, orgId);
    const day = await createDay(prisma, orgId, {
      employeeId: seed.employee.id,
      placementId: seed.placement.id,
      date: "2026-04-06",
      markedById: admin.id,
      status: "PRESENT",
    });

    const drafted = await draftRun(token, {
      periodStart: "2026-04-01",
      periodEnd: "2026-04-30",
    });
    assert.equal(drafted.response.status, 200, JSON.stringify(drafted.body));
    const run = drafted.body.data as PayRunDto;
    assert.equal(run.lines[0]!.items.length, 1);

    const grant = await issuePinGrant(token, "voidPayRun", run.id);
    const voided = await voidRun(token, run.id, {
      reason: "Period drafted in error",
      version: run.version,
    }, { stepUpGrant: grant.grant });
    assert.equal(voided.response.status, 200, JSON.stringify(voided.body));
    assertValid(validators.success.voidPayRun, voided.body, "voidPayRun");
    assert.equal((voided.body.data as PayRunDto).status, "VOID");

    const stored = await prisma.pay_run.findUniqueOrThrow({
      where: { id: run.id },
    });
    assert.equal(stored.status, "VOID");
    assert.equal(await prisma.pay_line_item.count({ where: { voided_at: null } }), 0);
    assert.equal(
      await prisma.pay_line_item.count({ where: { voided_at: { not: null } } }),
      1,
      "the item is voided in the same transaction",
    );
    const line = await prisma.pay_line.findFirstOrThrow({ where: { pay_run_id: run.id } });
    assert.equal(line.status, "VOID");
    assert.equal((await liveItemsForDay(prisma, day.id)).length, 0);

    const redrafted = await draftRun(token, {
      periodStart: "2026-04-01",
      periodEnd: "2026-04-30",
    });
    assert.equal(redrafted.response.status, 200, JSON.stringify(redrafted.body));
    const newRun = redrafted.body.data as PayRunDto;
    assert.notEqual(newRun.id, run.id, "a voided run releases its period");
    assert.equal(newRun.lines[0]!.items.length, 1);
    assert.equal((await liveItemsForDay(prisma, day.id)).length, 1);

    // A July day so this draft actually claims a line to mark PAID (the only
    // other day belongs to the April run and is already claimed).
    await createDay(prisma, orgId, {
      employeeId: seed.employee.id,
      placementId: seed.placement.id,
      date: "2026-07-06",
      markedById: admin.id,
      status: "PRESENT",
    });
    const paidDraft = await draftRun(token, {
      periodStart: "2026-07-01",
      periodEnd: "2026-07-31",
    });
    assert.equal(paidDraft.response.status, 200, JSON.stringify(paidDraft.body));
    const paidRun = paidDraft.body.data as PayRunDto;
    await prisma.pay_line.updateMany({
      where: { pay_run_id: paidRun.id },
      data: { status: "PAID", paid_at: new Date(), paid_by: admin.id },
    });
    const paidGrant = await issuePinGrant(token, "voidPayRun", paidRun.id);
    const refused = await voidRun(token, paidRun.id, {
      reason: "Trying to void a paid run",
      version: paidRun.version,
    }, { stepUpGrant: paidGrant.grant });
    assert.equal(refused.response.status, 409, JSON.stringify(refused.body));
    assertValid(validators.error, refused.body, "void of a paid run");
    assert.equal(refused.body.error?.code, "CONFLICT");
    assert.equal(
      (await prisma.pay_run.findUniqueOrThrow({ where: { id: paidRun.id } })).status,
      "DRAFT",
      "a refused void changes nothing",
    );
  });
});

test("T30-10 payroll summary preview equals the drafted line", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    const seed = await seedWorkforce(prisma, orgId);
    const dates = ["2026-02-02", "2026-02-03", "2026-02-04", "2026-02-05", "2026-02-06"];
    for (const date of dates) {
      await createDay(prisma, orgId, {
        employeeId: seed.employee.id,
        placementId: seed.placement.id,
        date,
        markedById: admin.id,
        status: "PRESENT",
      });
    }

    const preview = await fetchSummary(token, "month=2026-02");
    assert.equal(preview.response.status, 200, JSON.stringify(preview.body));
    assertValid(
      validators.success.getPayrollSummary,
      preview.body,
      "getPayrollSummary preview",
    );
    const previewLines = preview.body.data as PayLineDto[];
    assert.equal(previewLines.length, 1);
    const expectedGross = dates.length * 85000;
    assert.equal(previewLines[0]!.grossPaise, expectedGross);
    assert.equal(previewLines[0]!.netPaise, expectedGross);
    assert.equal(previewLines[0]!.payableDays, dates.length);
    assert.equal(previewLines[0]!.items.length, dates.length);
    assert.equal(previewLines[0]!.status, "PENDING");
    assert.ok(
      UUID_PATTERN.test(previewLines[0]!.id),
      "the preview line carries a deterministic preview id",
    );
    assert.equal(
      await prisma.pay_line.count(),
      0,
      "a preview writes nothing",
    );

    const again = await fetchSummary(token, "month=2026-02");
    assert.equal(again.response.status, 200, JSON.stringify(again.body));
    assert.equal(
      (again.body.data as PayLineDto[])[0]!.id,
      previewLines[0]!.id,
      "the preview id is stable across calls",
    );

    const filtered = await fetchSummary(
      token,
      `month=2026-02&projectId=${randomUUID()}`,
    );
    assert.equal(filtered.response.status, 200, JSON.stringify(filtered.body));
    assert.equal(
      (filtered.body.data as PayLineDto[]).length,
      0,
      "an unrelated project filter returns nothing",
    );
    const ownProject = await fetchSummary(
      token,
      `month=2026-02&projectId=${seed.project.id}`,
    );
    assert.equal(ownProject.response.status, 200, JSON.stringify(ownProject.body));
    assert.equal((ownProject.body.data as PayLineDto[]).length, 1);

    const drafted = await draftRun(token, {
      periodStart: "2026-02-02",
      periodEnd: "2026-02-06",
    });
    assert.equal(drafted.response.status, 200, JSON.stringify(drafted.body));
    const run = drafted.body.data as PayRunDto;
    assert.equal(run.lines[0]!.grossPaise, expectedGross);

    const persisted = await fetchSummary(token, "month=2026-02");
    assert.equal(persisted.response.status, 200, JSON.stringify(persisted.body));
    const persistedLines = persisted.body.data as PayLineDto[];
    assert.equal(persistedLines.length, 1);
    const storedLine = await prisma.pay_line.findFirstOrThrow({
      where: { pay_run_id: run.id },
    });
    assert.equal(
      persistedLines[0]!.id,
      storedLine.id,
      "once a run covers the month the summary reads the stored line",
    );
    assert.equal(persistedLines[0]!.grossPaise, expectedGross);
    assert.equal(persistedLines[0]!.netPaise, expectedGross);
    assert.equal(persistedLines[0]!.status, "PENDING");

    const emptyMonth = await fetchSummary(token, "month=2026-03");
    assert.equal(emptyMonth.response.status, 200, JSON.stringify(emptyMonth.body));
    assert.equal((emptyMonth.body.data as PayLineDto[]).length, 0);
  });
});

test("T30-11 export payroll CSV totals equal the line", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    const seed = await seedWorkforce(prisma, orgId);
    const dates = ["2026-02-02", "2026-02-03", "2026-02-04"];
    for (const date of dates) {
      await createDay(prisma, orgId, {
        employeeId: seed.employee.id,
        placementId: seed.placement.id,
        date,
        markedById: admin.id,
        status: "PRESENT",
      });
    }
    const expectedGross = dates.length * 85000;

    const previewExport = await postExport(token, { month: "2026-02" });
    assert.equal(previewExport.response.status, 200, JSON.stringify(previewExport.body));
    assertValid(
      validators.success.exportPayroll,
      previewExport.body,
      "exportPayroll preview",
    );
    const previewRef = previewExport.body.data as FileRef;
    assert.equal(previewRef.status, "READY");

    const readCsv = async (fileId: string): Promise<string[][]> => {
      const row = await prisma.file_object.findUniqueOrThrow({ where: { id: fileId } });
      assert.equal(row.org_id, orgId);
      assert.equal(row.status, "READY");
      assert.ok(row.sha256, "checksum stored");
      const stored = await getFileStorage().getObject(row.storage_key);
      assert.ok(stored, "csv object exists in private storage");
      return parseCsv(stored!.body.toString("utf8"));
    };

    const previewRecords = await readCsv(previewRef.fileId);
    assert.deepEqual(previewRecords[0], [...CSV_COLUMNS]);
    assert.equal(previewRecords.length, 2, "header plus one employee");
    const previewRow = previewRecords[1]!;
    assert.equal(previewRow[0], seed.employee.id);
    assert.equal(previewRow[1], seed.employee.fullName);
    assert.equal(previewRow[2], "3");
    assert.equal(Number(previewRow[3]), expectedGross);
    assert.equal(Number(previewRow[4]), expectedGross);
    assert.equal(previewRow[5], "PENDING");
    assert.ok(
      !previewRow[3]!.includes("."),
      "money is exported as integer paise",
    );

    const drafted = await draftRun(token, {
      periodStart: "2026-02-02",
      periodEnd: "2026-02-04",
    });
    assert.equal(drafted.response.status, 200, JSON.stringify(drafted.body));
    const run = drafted.body.data as PayRunDto;
    assert.equal(run.lines[0]!.grossPaise, expectedGross);

    const storedExport = await postExport(token, { month: "2026-02" });
    assert.equal(storedExport.response.status, 200, JSON.stringify(storedExport.body));
    const storedRef = storedExport.body.data as FileRef;
    assert.notEqual(storedRef.fileId, previewRef.fileId);
    const storedRecords = await readCsv(storedRef.fileId);
    assert.deepEqual(storedRecords[0], [...CSV_COLUMNS]);
    assert.equal(storedRecords.length, 2);
    const storedRow = storedRecords[1]!;
    assert.equal(Number(storedRow[3]), run.lines[0]!.grossPaise);
    assert.equal(Number(storedRow[4]), run.lines[0]!.netPaise);
    assert.equal(
      Number(storedRow[3]),
      Number(previewRow[3]),
      "preview and stored export carry the same total",
    );
  });
});

test("T30-12 cross organisation run is not visible", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);

    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T30 Other ${otherOrgId}` },
    });
    const otherRun = await prisma.pay_run.create({
      data: {
        org_id: otherOrgId,
        period_start: dateOnly("2026-01-01"),
        period_end: dateOnly("2026-01-31"),
        status: "DRAFT",
        policy_snapshot: {},
      },
    });

    const drafted = await draftRun(token, {
      periodStart: "2026-01-01",
      periodEnd: "2026-01-31",
    });
    assert.equal(
      drafted.response.status,
      200,
      "another organisation's run does not block this period: " +
        JSON.stringify(drafted.body),
    );
    const ownRun = drafted.body.data as PayRunDto;
    assert.notEqual(ownRun.id, otherRun.id);

    const fetched = await fetchRun(token, otherRun.id);
    assert.equal(fetched.response.status, 404, JSON.stringify(fetched.body));
    assertValid(validators.error, fetched.body, "cross organisation getPayRun");
    assert.equal(fetched.body.error?.code, "NOT_FOUND");

    const listed = await listRuns(token);
    assert.equal(listed.response.status, 200, JSON.stringify(listed.body));
    const ids = (listed.body.data as PayRunDto[]).map((entry) => entry.id);
    assert.deepEqual(ids, [ownRun.id], "only this organisation's runs are listed");

    await enrollPin(token);
    const { grant } = await issuePinGrant(token, "lockPayRun", otherRun.id);
    const locked = await lockRun(token, otherRun.id, {
      version: 1,
      acknowledgeUnmarked: true,
    }, { stepUpGrant: grant });
    assert.equal(locked.response.status, 404, JSON.stringify(locked.body));
    assert.equal(locked.body.error?.code, "NOT_FOUND");
  });
});
