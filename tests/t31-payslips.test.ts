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

import { POST as login } from "../src/app/api/mobile/v1/auth/login/route";
import { POST as setPin } from "../src/app/api/mobile/v1/me/step-up/pin/route";
import { POST as stepUpVerify } from "../src/app/api/mobile/v1/me/step-up/verify/route";
import { GET as getPayrollSummary } from "../src/app/api/mobile/v1/payroll/summary/route";
import { GET as getPayRun } from "../src/app/api/mobile/v1/payroll/runs/[id]/route";
import { POST as lockPayRun } from "../src/app/api/mobile/v1/payroll/runs/[id]/lock/route";
import { POST as draftPayRun } from "../src/app/api/mobile/v1/payroll/runs/route";
import { POST as postPayLine } from "../src/app/api/mobile/v1/payroll/lines/[id]/pay/route";
import { POST as postReversePayLine } from "../src/app/api/mobile/v1/payroll/lines/[id]/reverse/route";
import {
  GET as getAdjustmentsList,
  POST as postAdjustment,
} from "../src/app/api/mobile/v1/payroll/adjustments/route";
import { GET as getPayslipList } from "../src/app/api/mobile/v1/me/payslips/route";
import { GET as getPayslipDetail } from "../src/app/api/mobile/v1/me/payslips/[id]/route";
import { getFileStorage } from "../src/server/domain/files/storage";
import { createTargetPrisma } from "../src/server/platform/db";
import { disconnectTargetPrisma } from "../src/server/platform/runtime";
import { processNextOutboxEvent } from "../src/server/worker/outboxWorker";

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
const handoff = path.join(root, "handoff");
const openapiPath = path.join(handoff, "openapi.yaml");
const BUCKET = "t31-private-bucket";

// Idempotency keys must be UUIDs (requireIdempotencyKey).
const KEY_PAY_1 = "a3100000-0000-4000-8000-000000000001";
const KEY_PAY_2 = "a3100000-0000-4000-8000-000000000002";
const KEY_ADJ_1 = "a3100000-0000-4000-8000-000000000003";
const KEY_REV_1 = "a3100000-0000-4000-8000-000000000004";
const KEY_REV_2 = "a3100000-0000-4000-8000-000000000005";
const KEY_REV_NO_GRANT = "a3100000-0000-4000-8000-000000000006";
const KEY_STALE = "a3100000-0000-4000-8000-000000000007";
const KEY_STALE_RETRY = "a3100000-0000-4000-8000-000000000008";

process.env.AUTH_SECRET ??= "t31-test-secret-0123456789abcdef";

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
  process.env.FILE_STORAGE_ACCESS_KEY_ID = "t31-access-key";
  process.env.FILE_STORAGE_SECRET_ACCESS_KEY = "t31-secret-key";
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
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T31 tests",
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
  const name = `erp_t31_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
      data: { id: orgId, name: `T31 Organization ${orgId}` },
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
  const email = `t31-${id}@example.test`;
  const password = "Password123!";
  const name = fullName ?? `T31 ${role}`;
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
      getPayRun: success("/payroll/runs/{id}", "get"),
      lockPayRun: success("/payroll/runs/{id}/lock", "post"),
      payLine: success("/payroll/lines/{id}/pay", "post"),
      reversePayLine: success("/payroll/lines/{id}/reverse", "post"),
      listAdjustments: success("/payroll/adjustments", "get"),
      createAdjustment: success("/payroll/adjustments", "post"),
      listMyPayslips: success("/me/payslips", "get"),
      getMyPayslip: success("/me/payslips/{id}", "get"),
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

async function createProject(
  prisma: TestPrisma,
  orgId: string,
  name = "T31 Site",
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
      code: `T31_${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`,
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
    costRatePaise?: number;
    billRatePaise?: number;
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
      is_night_shift: false,
      status: input.status ?? "PRESENT",
      cost_rate_paise: BigInt(input.costRatePaise ?? 80000),
      bill_rate_paise: BigInt(input.billRatePaise ?? 120000),
      night_allowance_paise: BigInt(0),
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
): Promise<Seed> {
  const project = await createProject(prisma, orgId);
  const role = await createRole(prisma, orgId);
  const employee = await createUser(prisma, orgId, "EMPLOYEE");
  const placement = await createPlacement(prisma, orgId, {
    employeeId: employee.id,
    projectId: project.id,
    jobRoleId: role.id,
  });
  return { project, role, employee, placement };
}

/** Marks the first `count` days of `month` (YYYY-MM) as PRESENT. */
async function createMonthDays(
  prisma: TestPrisma,
  orgId: string,
  markedById: string,
  seed: Seed,
  month: string,
  count: number,
): Promise<void> {
  for (let day = 1; day <= count; day += 1) {
    await createDay(prisma, orgId, {
      employeeId: seed.employee.id,
      placementId: seed.placement.id,
      date: `${month}-${String(day).padStart(2, "0")}`,
      markedById,
      status: "PRESENT",
    });
  }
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
  paidAt?: string;
  bankLast4?: string;
  payslipFileId?: string;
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

type AdjustmentDto = {
  id?: string;
  employeeId: string;
  amountPaise: number;
  reason: string;
  sourceChangeId?: string;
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

async function fetchSummary(
  token: string,
  query: string,
): Promise<ApiResult> {
  return invoke(
    getPayrollSummary as Handler,
    makeRequest("GET", `/payroll/summary?${query}`, { token }),
  );
}

/** payLine — POST /payroll/lines/{id}/pay (step-up + idempotent). */
async function payLine(
  token: string,
  lineId: string,
  body: unknown,
  options: { idempotencyKey?: string; stepUpGrant?: string } = {},
): Promise<ApiResult> {
  return invoke(
    postPayLine as Handler,
    makeRequest("POST", `/payroll/lines/${lineId}/pay`, {
      token,
      body,
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
      stepUpGrant: options.stepUpGrant,
    }),
    { id: lineId },
  );
}

/** reversePayLine — POST /payroll/lines/{id}/reverse (step-up + idempotent). */
async function reversePayLine(
  token: string,
  lineId: string,
  body: unknown,
  options: { idempotencyKey?: string; stepUpGrant?: string } = {},
): Promise<ApiResult> {
  return invoke(
    postReversePayLine as Handler,
    makeRequest("POST", `/payroll/lines/${lineId}/reverse`, {
      token,
      body,
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
      stepUpGrant: options.stepUpGrant,
    }),
    { id: lineId },
  );
}

/** listAdjustments — GET /payroll/adjustments. */
async function listAdjustments(
  token: string,
  query = "",
): Promise<ApiResult> {
  return invoke(
    getAdjustmentsList as Handler,
    makeRequest("GET", `/payroll/adjustments${query}`, { token }),
  );
}

/** createAdjustment — POST /payroll/adjustments (step-up + idempotent). */
async function createAdjustment(
  token: string,
  body: unknown,
  options: { idempotencyKey?: string; stepUpGrant?: string } = {},
): Promise<ApiResult> {
  return invoke(
    postAdjustment as Handler,
    makeRequest("POST", "/payroll/adjustments", {
      token,
      body,
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
      stepUpGrant: options.stepUpGrant,
    }),
  );
}

/** listMyPayslips — GET /me/payslips (employee self only). */
async function listMyPayslips(token: string, query = ""): Promise<ApiResult> {
  return invoke(
    getPayslipList as Handler,
    makeRequest("GET", `/me/payslips${query}`, { token }),
  );
}

/** getMyPayslip — GET /me/payslips/{id} (employee self only). */
async function getMyPayslip(
  token: string,
  lineId: string,
): Promise<ApiResult> {
  return invoke(
    getPayslipDetail as Handler,
    makeRequest("GET", `/me/payslips/${lineId}`, { token }),
    { id: lineId },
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

/** Pulls every due outbox event through the worker until the queue is empty. */
async function drainOutbox(prisma: TestPrisma): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const result = await processNextOutboxEvent(prisma, {
      now: new Date(),
      leaseMs: 1_000,
      maxAttempts: 3,
      backoffMs: 1,
    });
    if (!result.processed) {
      return;
    }
    assert.notEqual(
      result.outcome,
      "DEAD_LETTER",
      `payslip generation dead-lettered: ${JSON.stringify(result)}`,
    );
  }
}

function unescapePdfString(value: string): string {
  return value.replace(/\\([()\\])/g, "$1");
}

/** Extracts the text of every `Tj` show-text operator from a PDF. */
function extractPdfText(bytes: Buffer): string {
  const raw = bytes.toString("latin1");
  const parts: string[] = [];
  const pattern = /\(((?:\\.|[^\\)])*)\)\s*Tj/g;
  let match = pattern.exec(raw);
  while (match !== null) {
    parts.push(unescapePdfString(match[1]!));
    match = pattern.exec(raw);
  }
  return parts.join("\n");
}

/**
 * Locks a January run for the given workforce and returns the drafted run
 * plus the locked line ids.
 */
async function seedLockedJanuaryRun(
  prisma: TestPrisma,
  orgId: string,
  admin: TestUser,
  token: string,
  seeds: Seed[],
): Promise<PayRunDto> {
  for (const seed of seeds) {
    await createMonthDays(prisma, orgId, admin.id, seed, "2026-01", 3);
  }
  const drafted = await draftRun(token, {
    periodStart: "2026-01-01",
    periodEnd: "2026-01-31",
  });
  assert.equal(drafted.response.status, 200, JSON.stringify(drafted.body));
  const run = drafted.body.data as PayRunDto;
  assert.equal(run.lines.length, seeds.length);
  const grant = await issuePinGrant(token, "lockPayRun", run.id);
  const locked = await lockRun(
    token,
    run.id,
    { version: run.version, acknowledgeUnmarked: true },
    { stepUpGrant: grant.grant },
  );
  assert.equal(locked.response.status, 200, JSON.stringify(locked.body));
  assert.equal((locked.body.data as PayRunDto).status, "LOCKED");
  return run;
}

test("T31-01 double pay refused", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    await enrollPin(token);
    const seed = await seedWorkforce(prisma, orgId);
    await prisma.user_account.update({
      where: { id: seed.employee.id },
      data: { bank_last4: "4242" },
    });
    await createMonthDays(prisma, orgId, admin.id, seed, "2026-01", 5);

    const drafted = await draftRun(token, {
      periodStart: "2026-01-01",
      periodEnd: "2026-01-31",
    });
    assert.equal(drafted.response.status, 200, JSON.stringify(drafted.body));
    const run = drafted.body.data as PayRunDto;
    const line = run.lines[0]!;
    const lockGrant = await issuePinGrant(token, "lockPayRun", run.id);
    const locked = await lockRun(
      token,
      run.id,
      { version: run.version, acknowledgeUnmarked: true },
      { stepUpGrant: lockGrant.grant },
    );
    assert.equal(locked.response.status, 200, JSON.stringify(locked.body));

    const body = {
      paidOn: "2026-01-31",
      reference: "UTR-2026-0001",
      version: line.version,
    };

    // A payment without a step-up grant is refused before anything changes.
    const withoutGrant = await payLine(token, line.id, body);
    assert.equal(
      withoutGrant.response.status,
      412,
      JSON.stringify(withoutGrant.body),
    );
    assertValid(validators.error, withoutGrant.body, "payLine without grant");
    assert.equal(withoutGrant.body.error?.code, "STEP_UP_REQUIRED");

    const grant = await issuePinGrant(token, "payLine", line.id);
    const paid = await payLine(token, line.id, body, {
      stepUpGrant: grant.grant,
      idempotencyKey: KEY_PAY_1,
    });
    assert.equal(paid.response.status, 200, JSON.stringify(paid.body));
    assertValid(validators.success.payLine, paid.body, "payLine");
    const paidLine = paid.body.data as PayLineDto;
    assert.equal(paidLine.status, "PAID");
    assert.equal(paidLine.netPaise, line.netPaise);
    assert.equal(paidLine.version, line.version + 1);
    assert.ok(
      paidLine.paidAt?.startsWith("2026-01-31"),
      `paidAt reports the payment date: ${paidLine.paidAt}`,
    );
    assert.equal(paidLine.bankLast4, "4242", "bank snapshot is taken");

    // Paying enqueues exactly one payslip PDF job for this line.
    const events = await prisma.outbox_event.findMany();
    assert.equal(events.length, 1, "one payslip outbox event");
    assert.equal(events[0]!.event_type, "payroll.payslip");
    assert.equal(events[0]!.aggregate_id, line.id);
    assert.equal(events[0]!.status, "PENDING");

    // Replaying the same idempotency key returns the stored response.
    const replayed = await payLine(token, line.id, body, {
      idempotencyKey: KEY_PAY_1,
    });
    assert.equal(replayed.response.status, 200, JSON.stringify(replayed.body));
    assert.deepEqual(replayed.body.data, paid.body.data);
    assert.equal(
      await prisma.outbox_event.count(),
      1,
      "replay does not enqueue a second job",
    );

    // A fresh request for an already paid line is refused: double pay.
    const grant2 = await issuePinGrant(token, "payLine", line.id);
    const second = await payLine(token, line.id, body, {
      stepUpGrant: grant2.grant,
      idempotencyKey: KEY_PAY_2,
    });
    assert.equal(second.response.status, 409, JSON.stringify(second.body));
    assertValid(validators.error, second.body, "double pay");
    assert.equal(second.body.error?.code, "CONFLICT");

    const row = await prisma.pay_line.findUniqueOrThrow({
      where: { id: line.id },
    });
    assert.equal(row.status, "PAID");
    assert.equal(
      row.version,
      line.version + 1,
      "the refused attempt changed nothing",
    );
    assert.equal(row.paid_by, admin.id);
    assert.equal(row.payment_reference, "UTR-2026-0001");
    assert.equal(await prisma.outbox_event.count(), 1);

    const runRow = await prisma.pay_run.findUniqueOrThrow({
      where: { id: run.id },
    });
    assert.equal(runRow.status, "PAID", "the run closes when every line is paid");
  });
});

test("T31-02 PDF totals equal pay line", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    await enrollPin(token);
    const seed = await seedWorkforce(prisma, orgId);
    await prisma.user_account.update({
      where: { id: seed.employee.id },
      data: { bank_last4: "9911" },
    });
    await createMonthDays(prisma, orgId, admin.id, seed, "2026-01", 5);

    const drafted = await draftRun(token, {
      periodStart: "2026-01-01",
      periodEnd: "2026-01-31",
    });
    assert.equal(drafted.response.status, 200, JSON.stringify(drafted.body));
    const run = drafted.body.data as PayRunDto;
    const line = run.lines[0]!;
    const lockGrant = await issuePinGrant(token, "lockPayRun", run.id);
    const locked = await lockRun(
      token,
      run.id,
      { version: run.version, acknowledgeUnmarked: true },
      { stepUpGrant: lockGrant.grant },
    );
    assert.equal(locked.response.status, 200, JSON.stringify(locked.body));

    const grant = await issuePinGrant(token, "payLine", line.id);
    const paid = await payLine(
      token,
      line.id,
      { paidOn: "2026-01-31", reference: "UTR-2026-0002", version: line.version },
      { stepUpGrant: grant.grant },
    );
    assert.equal(paid.response.status, 200, JSON.stringify(paid.body));
    const paidLine = paid.body.data as PayLineDto;
    assert.equal(paidLine.payslipFileId, undefined, "PDF is generated by the worker");

    // The worker renders the payslip from the stored snapshot.
    await drainOutbox(prisma);

    const event = await prisma.outbox_event.findFirstOrThrow({
      where: { event_type: "payroll.payslip" },
    });
    assert.equal(event.status, "DONE", event.last_error ?? "");

    const file = await prisma.file_object.findFirstOrThrow({
      where: { entity_type: "pay_line", entity_id: line.id },
    });
    assert.equal(file.kind, "PAYSLIP");
    assert.equal(file.content_type, "application/pdf");
    assert.equal(file.status, "READY");

    const lineRow = await prisma.pay_line.findUniqueOrThrow({
      where: { id: line.id },
    });
    assert.equal(
      lineRow.payslip_file_id,
      file.id,
      "the pay line points at its payslip file",
    );

    const downloaded = await getFileStorage().getObject(file.storage_key);
    assert.ok(downloaded, `stored object for ${file.storage_key}`);
    const bytes = downloaded!.body;
    assert.equal(
      bytes.subarray(0, 5).toString("latin1"),
      "%PDF-",
      "the stored object is a PDF",
    );

    const text = extractPdfText(bytes);
    assert.ok(
      text.includes(`Gross pay (paise): ${paidLine.grossPaise}`),
      `PDF gross equals the pay line:\n${text}`,
    );
    assert.ok(
      text.includes(`Net pay (paise): ${paidLine.netPaise}`),
      `PDF net equals the pay line:\n${text}`,
    );
    assert.ok(
      text.includes(seed.employee.fullName),
      "the payslip names the employee",
    );
    for (const item of paidLine.items) {
      const expected = `ITEM ${item.kind} ${item.workDate ?? "-"} ${item.amountPaise}`;
      assert.ok(
        text.includes(expected),
        `PDF contains item line "${expected}":\n${text}`,
      );
    }

    // Totals on the wire equal the totals in the database.
    assert.equal(paidLine.grossPaise, line.grossPaise);
    assert.equal(paidLine.netPaise, line.netPaise);
    assert.equal(
      paidLine.items.reduce((total, item) => total + item.amountPaise, 0),
      paidLine.grossPaise,
      "items sum to the gross",
    );

    // After the run the DTO reports the payslip file.
    const fetched = await fetchRun(token, run.id);
    assert.equal(fetched.response.status, 200, JSON.stringify(fetched.body));
    const afterLine = (fetched.body.data as PayRunDto).lines[0]!;
    assert.equal(afterLine.payslipFileId, file.id);
    assertValid(validators.success.getPayRun, fetched.body, "getPayRun");
  });
});

test("T31-03 employee sees only own payslips", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const adminToken = await loginUser(admin);
    await enrollPin(adminToken);
    const seedA = await seedWorkforce(prisma, orgId);
    const seedB = await seedWorkforce(prisma, orgId);
    const run = await seedLockedJanuaryRun(prisma, orgId, admin, adminToken, [
      seedA,
      seedB,
    ]);
    const lineA = run.lines.find(
      (entry) => entry.employeeId === seedA.employee.id,
    )!;
    const lineB = run.lines.find(
      (entry) => entry.employeeId === seedB.employee.id,
    )!;

    const tokenA = await loginUser(seedA.employee);
    const tokenB = await loginUser(seedB.employee);

    // listMyPayslips returns only the caller's own locked lines.
    const listA = await listMyPayslips(tokenA);
    assert.equal(listA.response.status, 200, JSON.stringify(listA.body));
    assertValid(validators.success.listMyPayslips, listA.body, "listMyPayslips");
    const linesA = listA.body.data as PayLineDto[];
    assert.equal(linesA.length, 1, "one payslip for employee A");
    assert.ok(
      linesA.every((entry) => entry.employeeId === seedA.employee.id),
      "only own payslips",
    );
    assert.equal(linesA[0]!.id, lineA.id);

    const listB = await listMyPayslips(tokenB);
    assert.equal(listB.response.status, 200, JSON.stringify(listB.body));
    const linesB = listB.body.data as PayLineDto[];
    assert.equal(linesB.length, 1, "one payslip for employee B");
    assert.equal(linesB[0]!.id, lineB.id);
    assert.ok(
      !linesB.some((entry) => entry.id === lineA.id),
      "employee B cannot see employee A's payslip",
    );

    // getMyPayslip serves the own line and hides everyone else's.
    const own = await getMyPayslip(tokenA, lineA.id);
    assert.equal(own.response.status, 200, JSON.stringify(own.body));
    assertValid(validators.success.getMyPayslip, own.body, "getMyPayslip");
    const ownLine = own.body.data as PayLineDto;
    assert.equal(ownLine.id, lineA.id);
    assert.equal(ownLine.employeeId, seedA.employee.id);
    assert.equal(ownLine.items.length, 3, "the snapshot breakdown is returned");

    const foreign = await getMyPayslip(tokenA, lineB.id);
    assert.equal(foreign.response.status, 404, JSON.stringify(foreign.body));
    assertValid(validators.error, foreign.body, "getMyPayslip of another employee");
    assert.equal(foreign.body.error?.code, "NOT_FOUND");

    // Draft lines are not payslips yet.
    await createMonthDays(prisma, orgId, admin.id, seedA, "2026-02", 3);
    const feb = await draftRun(adminToken, {
      periodStart: "2026-02-01",
      periodEnd: "2026-02-28",
    });
    assert.equal(feb.response.status, 200, JSON.stringify(feb.body));
    const febLine = (feb.body.data as PayRunDto).lines[0]!;
    const afterDraft = await listMyPayslips(tokenA);
    assert.equal(afterDraft.response.status, 200, JSON.stringify(afterDraft.body));
    const afterLines = afterDraft.body.data as PayLineDto[];
    assert.equal(afterLines.length, 1, "a draft line is not a payslip");
    assert.ok(
      !afterLines.some((entry) => entry.id === febLine.id),
      "the February draft line is not listed",
    );

    // The payslip endpoints are employee-only.
    const tokens = await createTokens(prisma, orgId);
    for (const role of [
      "SUPER_ADMIN",
      "ADMIN",
      "SUPERVISOR",
      "VIEWER",
    ] as TestRole[]) {
      const deniedList = await listMyPayslips(tokens[role].token);
      assert.equal(
        deniedList.response.status,
        403,
        `listMyPayslips denies ${role}: ${JSON.stringify(deniedList.body)}`,
      );
      assert.equal(deniedList.body.error?.code, "FORBIDDEN");
      const deniedGet = await getMyPayslip(tokens[role].token, lineA.id);
      assert.equal(
        deniedGet.response.status,
        403,
        `getMyPayslip denies ${role}: ${JSON.stringify(deniedGet.body)}`,
      );
    }
    const employeeList = await listMyPayslips(tokens.EMPLOYEE.token);
    assert.equal(employeeList.response.status, 200, JSON.stringify(employeeList.body));
    assert.equal((employeeList.body.data as PayLineDto[]).length, 0);

    // Employees are refused every admin payroll operation.
    const deniedPay = await payLine(tokenA, lineB.id, {
      paidOn: "2026-01-31",
      reference: "nope",
      version: lineB.version,
    });
    assert.equal(deniedPay.response.status, 403, JSON.stringify(deniedPay.body));
    assert.equal(deniedPay.body.error?.code, "FORBIDDEN");
    const deniedReverse = await reversePayLine(tokenA, lineB.id, {
      reason: "nope",
      version: lineB.version,
    });
    assert.equal(
      deniedReverse.response.status,
      403,
      JSON.stringify(deniedReverse.body),
    );
    const deniedListAdjustments = await listAdjustments(tokenA);
    assert.equal(
      deniedListAdjustments.response.status,
      403,
      JSON.stringify(deniedListAdjustments.body),
    );
    const deniedCreate = await createAdjustment(tokenA, {
      employeeId: seedB.employee.id,
      amountPaise: 100,
      reason: "nope",
    });
    assert.equal(
      deniedCreate.response.status,
      403,
      JSON.stringify(deniedCreate.body),
    );
  });
});

test("T31-04 negative adjustment larger than pay carries forward", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    await enrollPin(token);
    const seed = await seedWorkforce(prisma, orgId);
    await createMonthDays(prisma, orgId, admin.id, seed, "2026-01", 5);

    // January is paid in full.
    const january = await draftRun(token, {
      periodStart: "2026-01-01",
      periodEnd: "2026-01-31",
    });
    assert.equal(january.response.status, 200, JSON.stringify(january.body));
    const janRun = january.body.data as PayRunDto;
    const janLine = janRun.lines[0]!;
    const janLock = await issuePinGrant(token, "lockPayRun", janRun.id);
    const janLocked = await lockRun(
      token,
      janRun.id,
      { version: janRun.version, acknowledgeUnmarked: true },
      { stepUpGrant: janLock.grant },
    );
    assert.equal(janLocked.response.status, 200, JSON.stringify(janLocked.body));
    const janGrant = await issuePinGrant(token, "payLine", janLine.id);
    const janPaid = await payLine(
      token,
      janLine.id,
      {
        paidOn: "2026-01-31",
        reference: "UTR-2026-0003",
        version: janLine.version,
      },
      { stepUpGrant: janGrant.grant },
    );
    assert.equal(janPaid.response.status, 200, JSON.stringify(janPaid.body));

    // February's pay, taken from the server preview (integer paise).
    await createMonthDays(prisma, orgId, admin.id, seed, "2026-02", 10);
    const preview = await fetchSummary(token, "month=2026-02");
    assert.equal(preview.response.status, 200, JSON.stringify(preview.body));
    const previewLine = (preview.body.data as PayLineDto[])[0]!;
    const febGross = previewLine.grossPaise;
    assert.ok(Number.isInteger(febGross) && febGross > 0, `febGross=${febGross}`);

    // A negative adjustment larger than February's pay.
    const adjustmentAmount = -(febGross + 500);
    const adjGrant = await issuePinGrant(
      token,
      "createAdjustment",
      seed.employee.id,
    );
    const created = await createAdjustment(
      token,
      {
        employeeId: seed.employee.id,
        amountPaise: adjustmentAmount,
        reason: "Recovery of an overpayment",
      },
      { stepUpGrant: adjGrant.grant, idempotencyKey: KEY_ADJ_1 },
    );
    assert.equal(created.response.status, 200, JSON.stringify(created.body));
    assertValid(
      validators.success.createAdjustment,
      created.body,
      "createAdjustment",
    );
    const adjustment = created.body.data as AdjustmentDto;
    assert.equal(adjustment.status, "PENDING");
    assert.equal(adjustment.amountPaise, adjustmentAmount);
    assert.ok(Number.isInteger(adjustment.amountPaise));

    const replayed = await createAdjustment(
      token,
      {
        employeeId: seed.employee.id,
        amountPaise: adjustmentAmount,
        reason: "Recovery of an overpayment",
      },
      { idempotencyKey: KEY_ADJ_1 },
    );
    assert.equal(replayed.response.status, 200, JSON.stringify(replayed.body));
    assert.equal(
      (replayed.body.data as AdjustmentDto).id,
      adjustment.id,
      "replay returns the stored adjustment",
    );
    assert.equal(
      await prisma.pay_adjustment.count(),
      1,
      "replay does not create a second row",
    );

    // The February draft absorbs only what the run can pay.
    const february = await draftRun(token, {
      periodStart: "2026-02-01",
      periodEnd: "2026-02-28",
    });
    assert.equal(february.response.status, 200, JSON.stringify(february.body));
    const febRun = february.body.data as PayRunDto;
    const febLine = febRun.lines[0]!;
    const febAdjustments = febLine.items.filter(
      (item) => item.kind === "ADJUSTMENT",
    );
    assert.equal(febAdjustments.length, 1, "one applied adjustment");
    assert.equal(
      febAdjustments[0]!.amountPaise,
      -febGross,
      "exactly the run's pay is applied",
    );
    assert.equal(febLine.grossPaise, 0, "gross floors at zero, never negative");
    assert.equal(febLine.netPaise, 0);
    assert.ok(Number.isInteger(febLine.netPaise));

    const rows = await prisma.pay_adjustment.findMany({
      orderBy: { id: "asc" },
    });
    assert.equal(rows.length, 2, "original row plus carry-forward row");
    const original = rows.find(
      (row) => row.amount_paise === BigInt(adjustmentAmount),
    )!;
    const carry = rows.find((row) => row.amount_paise === BigInt(-500))!;
    assert.ok(original, "the original adjustment row exists");
    assert.ok(carry, "the remainder carries forward as -500 paise");
    assert.equal(
      original.status,
      "APPLIED",
      "the consumed adjustment is marked applied",
    );
    assert.equal(carry.status, "PENDING", "the remainder is still pending");
    assert.ok(
      carry.reason.startsWith("Carried forward:"),
      `carry-forward reason: ${carry.reason}`,
    );
    assert.equal(
      original.amount_paise,
      BigInt(adjustmentAmount),
      "the original row is never rewritten",
    );

    // March applies the carried remainder.
    await createMonthDays(prisma, orgId, admin.id, seed, "2026-03", 5);
    const march = await draftRun(token, {
      periodStart: "2026-03-01",
      periodEnd: "2026-03-31",
    });
    assert.equal(march.response.status, 200, JSON.stringify(march.body));
    const marLine = (march.body.data as PayRunDto).lines[0]!;
    const marAdjustments = marLine.items.filter(
      (item) => item.kind === "ADJUSTMENT",
    );
    assert.equal(marAdjustments.length, 1, "the carried row is applied once");
    assert.equal(marAdjustments[0]!.amountPaise, -500);
    const marBaseGross = marLine.items
      .filter((item) => item.kind === "BASE_PAY")
      .reduce((total, item) => total + item.amountPaise, 0);
    assert.equal(
      marLine.netPaise,
      marBaseGross - 500,
      "the carry-forward reduces March's pay",
    );
    assert.ok(Number.isInteger(marLine.netPaise));
    const carryAfter = await prisma.pay_adjustment.findUniqueOrThrow({
      where: { id: carry.id },
    });
    assert.equal(carryAfter.status, "APPLIED");

    // An admin sees both adjustment records with their final statuses.
    const listed = await listAdjustments(token);
    assert.equal(listed.response.status, 200, JSON.stringify(listed.body));
    assertValid(
      validators.success.listAdjustments,
      listed.body,
      "listAdjustments",
    );
    const adjustments = listed.body.data as AdjustmentDto[];
    assert.equal(adjustments.length, 2);
    assert.ok(
      adjustments.every((entry) => entry.status === "APPLIED"),
      "both adjustments ended applied",
    );
    assert.ok(
      adjustments.some(
        (entry) => entry.amountPaise === adjustmentAmount,
      ),
      "the original amount is listed unchanged",
    );
  });
});

test("T31-05 operations role matrix invalid input and replay", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    const admin = tokens.ADMIN;
    const superAdmin = tokens.SUPER_ADMIN;
    await enrollPin(admin.token);
    await enrollPin(superAdmin.token);

    const seedA = await seedWorkforce(prisma, orgId);
    const seedB = await seedWorkforce(prisma, orgId);
    const january = await seedLockedJanuaryRun(
      prisma,
      orgId,
      admin,
      admin.token,
      [seedA, seedB],
    );
    const lineA = january.lines.find(
      (entry) => entry.employeeId === seedA.employee.id,
    )!;
    const lineB = january.lines.find(
      (entry) => entry.employeeId === seedB.employee.id,
    )!;

    const payBodyA = {
      paidOn: "2026-01-31",
      reference: "UTR-A",
      version: lineA.version,
    };
    const payBodyB = {
      paidOn: "2026-01-31",
      reference: "UTR-B",
      version: lineB.version,
    };

    // Each forbidden role is refused on every admin operation.
    for (const role of ["SUPERVISOR", "EMPLOYEE", "VIEWER"] as TestRole[]) {
      const deniedPay = await payLine(tokens[role].token, lineA.id, payBodyA);
      assert.equal(
        deniedPay.response.status,
        403,
        `payLine denies ${role}: ${JSON.stringify(deniedPay.body)}`,
      );
      assert.equal(deniedPay.body.error?.code, "FORBIDDEN");
      const deniedReverse = await reversePayLine(
        tokens[role].token,
        lineA.id,
        { reason: "not allowed", version: lineA.version },
      );
      assert.equal(
        deniedReverse.response.status,
        403,
        `reversePayLine denies ${role}: ${JSON.stringify(deniedReverse.body)}`,
      );
      const deniedList = await listAdjustments(tokens[role].token);
      assert.equal(
        deniedList.response.status,
        403,
        `listAdjustments denies ${role}: ${JSON.stringify(deniedList.body)}`,
      );
      const deniedCreate = await createAdjustment(tokens[role].token, {
        employeeId: seedA.employee.id,
        amountPaise: 100,
        reason: "not allowed",
      });
      assert.equal(
        deniedCreate.response.status,
        403,
        `createAdjustment denies ${role}: ${JSON.stringify(deniedCreate.body)}`,
      );
    }

    // Allowed roles perform the money operations.
    const saPayGrant = await issuePinGrant(
      superAdmin.token,
      "payLine",
      lineA.id,
    );
    const saPaid = await payLine(superAdmin.token, lineA.id, payBodyA, {
      stepUpGrant: saPayGrant.grant,
    });
    assert.equal(saPaid.response.status, 200, JSON.stringify(saPaid.body));
    assertValid(validators.success.payLine, saPaid.body, "payLine SUPER_ADMIN");

    const adminPayGrant = await issuePinGrant(admin.token, "payLine", lineB.id);
    const adminPaid = await payLine(admin.token, lineB.id, payBodyB, {
      stepUpGrant: adminPayGrant.grant,
    });
    assert.equal(adminPaid.response.status, 200, JSON.stringify(adminPaid.body));
    assertValid(validators.success.payLine, adminPaid.body, "payLine ADMIN");

    const listedEarly = await listAdjustments(admin.token);
    assert.equal(listedEarly.response.status, 200, JSON.stringify(listedEarly.body));
    const saListed = await listAdjustments(superAdmin.token);
    assert.equal(saListed.response.status, 200, JSON.stringify(saListed.body));

    // Reversal creates a compensating record; the paid history stays.
    const rowA = await prisma.pay_line.findUniqueOrThrow({
      where: { id: lineA.id },
    });
    const reverseGrant = await issuePinGrant(
      admin.token,
      "reversePayLine",
      lineA.id,
    );
    const reversed = await reversePayLine(
      admin.token,
      lineA.id,
      { reason: "Paid to the wrong account", version: rowA.version },
      { stepUpGrant: reverseGrant.grant, idempotencyKey: KEY_REV_1 },
    );
    assert.equal(reversed.response.status, 200, JSON.stringify(reversed.body));
    assertValid(
      validators.success.reversePayLine,
      reversed.body,
      "reversePayLine",
    );
    assert.equal(
      (reversed.body.data as PayLineDto).status,
      "PAID",
      "reversal does not overwrite the paid line",
    );
    const reversalRow = await prisma.pay_adjustment.findFirstOrThrow({
      where: {
        employee_id: seedA.employee.id,
        amount_paise: -rowA.net_paise,
      },
    });
    assert.equal(reversalRow.status, "PENDING");
    assert.equal(reversalRow.reason, "Paid to the wrong account");

    const reversalReplay = await reversePayLine(
      admin.token,
      lineA.id,
      { reason: "Paid to the wrong account", version: rowA.version },
      { idempotencyKey: KEY_REV_1 },
    );
    assert.equal(
      reversalReplay.response.status,
      200,
      JSON.stringify(reversalReplay.body),
    );
    assert.equal(
      await prisma.pay_adjustment.count(),
      1,
      "replay does not create a second compensating record",
    );

    const reverseGrant2 = await issuePinGrant(
      admin.token,
      "reversePayLine",
      lineA.id,
    );
    const secondReverse = await reversePayLine(
      admin.token,
      lineA.id,
      { reason: "Duplicate reversal", version: rowA.version },
      { stepUpGrant: reverseGrant2.grant, idempotencyKey: KEY_REV_2 },
    );
    assert.equal(
      secondReverse.response.status,
      409,
      JSON.stringify(secondReverse.body),
    );
    assert.equal(secondReverse.body.error?.code, "CONFLICT");

    // Invalid input is rejected before any handler runs.
    const badDate = await payLine(admin.token, lineA.id, {
      ...payBodyA,
      paidOn: "31-01-2026",
    });
    assert.equal(badDate.response.status, 400, JSON.stringify(badDate.body));
    assertValid(validators.error, badDate.body, "payLine invalid paidOn");
    assert.equal(badDate.body.error?.code, "VALIDATION_FAILED");

    const missingReference = await payLine(admin.token, lineA.id, {
      paidOn: "2026-01-31",
      version: lineA.version,
    });
    assert.equal(
      missingReference.response.status,
      400,
      JSON.stringify(missingReference.body),
    );

    const blankReason = await reversePayLine(admin.token, lineA.id, {
      reason: "   ",
      version: rowA.version,
    });
    assert.equal(blankReason.response.status, 400, JSON.stringify(blankReason.body));

    const zeroAmount = await createAdjustment(admin.token, {
      employeeId: seedA.employee.id,
      amountPaise: 0,
      reason: "zero is not an adjustment",
    });
    assert.equal(zeroAmount.response.status, 400, JSON.stringify(zeroAmount.body));
    assertValid(validators.error, zeroAmount.body, "createAdjustment amount 0");

    const missingReason = await createAdjustment(admin.token, {
      employeeId: seedA.employee.id,
      amountPaise: 500,
    });
    assert.equal(
      missingReason.response.status,
      400,
      JSON.stringify(missingReason.body),
    );

    const badPayslipId = await getMyPayslip(
      tokens.EMPLOYEE.token,
      "not-a-uuid",
    );
    assert.equal(badPayslipId.response.status, 400, JSON.stringify(badPayslipId.body));
    assertValid(validators.error, badPayslipId.body, "getMyPayslip bad id");

    const badCursor = await listAdjustments(admin.token, "?cursor=garbage");
    assert.equal(badCursor.response.status, 400, JSON.stringify(badCursor.body));

    const badLimit = await listMyPayslips(tokens.EMPLOYEE.token, "?limit=0");
    assert.equal(badLimit.response.status, 400, JSON.stringify(badLimit.body));

    // Every gated operation demands a step-up grant.
    const noGrantPay = await payLine(admin.token, lineA.id, payBodyA);
    assert.equal(noGrantPay.response.status, 412, JSON.stringify(noGrantPay.body));
    assert.equal(noGrantPay.body.error?.code, "STEP_UP_REQUIRED");

    const noGrantReverse = await reversePayLine(
      admin.token,
      lineA.id,
      { reason: "needs a grant", version: rowA.version },
      { idempotencyKey: KEY_REV_NO_GRANT },
    );
    assert.equal(
      noGrantReverse.response.status,
      412,
      JSON.stringify(noGrantReverse.body),
    );

    const noGrantAdjust = await createAdjustment(admin.token, {
      employeeId: seedA.employee.id,
      amountPaise: 250,
      reason: "needs a grant",
    });
    assert.equal(
      noGrantAdjust.response.status,
      412,
      JSON.stringify(noGrantAdjust.body),
    );
    assert.equal(noGrantAdjust.body.error?.code, "STEP_UP_REQUIRED");
    assert.equal(
      await prisma.pay_adjustment.count(),
      1,
      "refused adjustments create nothing",
    );

    // A stale version is refused without consuming the grant.
    await createMonthDays(prisma, orgId, admin.id, seedA, "2026-02", 3);
    await createMonthDays(prisma, orgId, admin.id, seedB, "2026-02", 3);
    const february = await draftRun(admin.token, {
      periodStart: "2026-02-01",
      periodEnd: "2026-02-28",
    });
    assert.equal(february.response.status, 200, JSON.stringify(february.body));
    const febRun = february.body.data as PayRunDto;
    const febLineA = febRun.lines.find(
      (entry) => entry.employeeId === seedA.employee.id,
    )!;
    const febLock = await issuePinGrant(admin.token, "lockPayRun", febRun.id);
    const febLocked = await lockRun(
      admin.token,
      febRun.id,
      { version: febRun.version, acknowledgeUnmarked: true },
      { stepUpGrant: febLock.grant },
    );
    assert.equal(febLocked.response.status, 200, JSON.stringify(febLocked.body));

    const staleGrant = await issuePinGrant(admin.token, "payLine", febLineA.id);
    const stale = await payLine(
      admin.token,
      febLineA.id,
      {
        paidOn: "2026-02-28",
        reference: "UTR-STALE",
        version: febLineA.version + 1,
      },
      { stepUpGrant: staleGrant.grant, idempotencyKey: KEY_STALE },
    );
    assert.equal(stale.response.status, 412, JSON.stringify(stale.body));
    assertValid(validators.error, stale.body, "payLine stale version");
    assert.equal(stale.body.error?.code, "VERSION_CONFLICT");

    const retried = await payLine(
      admin.token,
      febLineA.id,
      { paidOn: "2026-02-28", reference: "UTR-STALE", version: febLineA.version },
      { stepUpGrant: staleGrant.grant, idempotencyKey: KEY_STALE_RETRY },
    );
    assert.equal(
      retried.response.status,
      200,
      `the refused attempt did not consume the grant: ${JSON.stringify(retried.body)}`,
    );
    assert.equal((retried.body.data as PayLineDto).status, "PAID");
  });
});
