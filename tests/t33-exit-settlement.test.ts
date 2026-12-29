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
import { GET as getMe } from "../src/app/api/mobile/v1/me/route";
import { POST as postExitPerson } from "../src/app/api/mobile/v1/people/[id]/exit/route";
import {
  DELETE as deletePerson,
  GET as getPerson,
} from "../src/app/api/mobile/v1/people/[id]/route";
import { GET as getSettlementRoute } from "../src/app/api/mobile/v1/settlements/[id]/route";
import { POST as postFinaliseSettlement } from "../src/app/api/mobile/v1/settlements/[id]/finalise/route";
import { POST as postPaySettlement } from "../src/app/api/mobile/v1/settlements/[id]/pay/route";
import { GET as getPayrollSummary } from "../src/app/api/mobile/v1/payroll/summary/route";
import { POST as draftPayRun } from "../src/app/api/mobile/v1/payroll/runs/route";
import { GET as getPayRun } from "../src/app/api/mobile/v1/payroll/runs/[id]/route";
import { POST as lockPayRunRoute } from "../src/app/api/mobile/v1/payroll/runs/[id]/lock/route";
import { POST as voidPayRunRoute } from "../src/app/api/mobile/v1/payroll/runs/[id]/void/route";
import { getFileStorage } from "../src/server/domain/files/storage";
import { istToday } from "../src/server/domain/policy/rules";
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
const BUCKET = "t33-private-bucket";

// Idempotency keys must be UUIDs (requireIdempotencyKey).
const KEY_EXIT_DRAFT = "b3300000-0000-4000-8000-000000000001";
const KEY_EXIT_OK = "b3300000-0000-4000-8000-000000000002";
const KEY_EXIT_REPLAY = "b3300000-0000-4000-8000-000000000003";
const KEY_EXIT_CONFLICT = "b3300000-0000-4000-8000-000000000004";
const KEY_EXIT_TODAY = "b3300000-0000-4000-8000-000000000005";
const KEY_EXIT_YESTERDAY = "b3300000-0000-4000-8000-000000000006";
const KEY_FINALISE = "b3300000-0000-4000-8000-000000000007";
const KEY_FINALISE_SECOND = "b3300000-0000-4000-8000-000000000009";
const KEY_PAY = "b3300000-0000-4000-8000-000000000010";
const KEY_PAY_SECOND = "b3300000-0000-4000-8000-000000000012";
const KEY_PAY_PENDING = "b3300000-0000-4000-8000-000000000013";
const KEY_DELETE = "b3300000-0000-4000-8000-000000000014";

process.env.AUTH_SECRET ??= "t33-test-secret-0123456789abcdef";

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
  process.env.FILE_STORAGE_ACCESS_KEY_ID = "t33-access-key";
  process.env.FILE_STORAGE_SECRET_ACCESS_KEY = "t33-secret-key";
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
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T33 tests",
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
  const name = `erp_t33_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
      data: { id: orgId, name: `T33 Organization ${orgId}` },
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
  const email = `t33-${id}@example.test`;
  const password = "Password123!";
  const name = fullName ?? `T33 ${role}`;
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
      exitPerson: success("/people/{id}/exit", "post"),
      getSettlement: success("/settlements/{id}", "get"),
      finaliseSettlement: success("/settlements/{id}/finalise", "post"),
      paySettlement: success("/settlements/{id}/pay", "post"),
      getPayrollSummary: success("/payroll/summary", "get"),
      draftPayRun: success("/payroll/runs", "post"),
      getPayRun: success("/payroll/runs/{id}", "get"),
      lockPayRun: success("/payroll/runs/{id}/lock", "post"),
      voidPayRun: success("/payroll/runs/{id}/void", "post"),
      getPerson: success("/people/{id}", "get"),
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
  name = "T33 Site",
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
      code: `T33_${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`,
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

type SettlementDto = {
  id: string;
  employeeId: string;
  lastWorkingDate: string;
  status: string;
  items: PayItemDto[];
  netPaise: number;
  fileId?: string;
  version: number;
};

/** exitPerson — POST /people/{id}/exit (step-up + idempotent). */
async function exitPerson(
  token: string,
  personId: string,
  body: unknown,
  options: { idempotencyKey?: string; stepUpGrant?: string } = {},
): Promise<ApiResult> {
  return invoke(
    postExitPerson as Handler,
    makeRequest("POST", `/people/${personId}/exit`, {
      token,
      body,
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
      stepUpGrant: options.stepUpGrant,
    }),
    { id: personId },
  );
}

/** getSettlement — GET /settlements/{id}. */
async function fetchSettlement(
  token: string,
  settlementId: string,
): Promise<ApiResult> {
  return invoke(
    getSettlementRoute as Handler,
    makeRequest("GET", `/settlements/${settlementId}`, { token }),
    { id: settlementId },
  );
}

/** finaliseSettlement — POST /settlements/{id}/finalise (step-up + idempotent). */
async function finaliseSettlement(
  token: string,
  settlementId: string,
  body: unknown,
  options: { idempotencyKey?: string; stepUpGrant?: string } = {},
): Promise<ApiResult> {
  return invoke(
    postFinaliseSettlement as Handler,
    makeRequest("POST", `/settlements/${settlementId}/finalise`, {
      token,
      body,
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
      stepUpGrant: options.stepUpGrant,
    }),
    { id: settlementId },
  );
}

/** paySettlement — POST /settlements/{id}/pay (step-up + idempotent). */
async function paySettlement(
  token: string,
  settlementId: string,
  body: unknown,
  options: { idempotencyKey?: string; stepUpGrant?: string } = {},
): Promise<ApiResult> {
  return invoke(
    postPaySettlement as Handler,
    makeRequest("POST", `/settlements/${settlementId}/pay`, {
      token,
      body,
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
      stepUpGrant: options.stepUpGrant,
    }),
    { id: settlementId },
  );
}

async function fetchPerson(token: string, personId: string): Promise<ApiResult> {
  return invoke(
    getPerson as Handler,
    makeRequest("GET", `/people/${personId}`, { token }),
    { id: personId },
  );
}

async function removePerson(
  token: string,
  personId: string,
  options: { idempotencyKey?: string; stepUpGrant?: string } = {},
): Promise<ApiResult> {
  return invoke(
    deletePerson as Handler,
    makeRequest("DELETE", `/people/${personId}`, {
      token,
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
      stepUpGrant: options.stepUpGrant,
    }),
    { id: personId },
  );
}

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
    lockPayRunRoute as Handler,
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
    voidPayRunRoute as Handler,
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
      `settlement PDF dead-lettered: ${JSON.stringify(result)}`,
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

function istDateOffset(days: number): string {
  return istToday(new Date(Date.now() + days * 86_400_000));
}

async function expectDeniedRole(
  role: TestRole,
  token: string,
  label: string,
  call: () => Promise<ApiResult>,
) {
  const denied = await call();
  assert.equal(
    denied.response.status,
    403,
    `${label} denies ${role}: ${JSON.stringify(denied.body)}`,
  );
  assert.equal(denied.body.error?.code, "FORBIDDEN");
  assertValid(validators.error, denied.body, `${label} ${role}`);
}

test("T33-01 settled day is not paid again by a pay run", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    await enrollPin(token);
    const seed = await seedWorkforce(prisma, orgId);
    await createMonthDays(prisma, orgId, admin.id, seed, "2026-01", 3);

    // What a January pay run would pay before anybody exits.
    const preview = await fetchSummary(token, "month=2026-01");
    assert.equal(preview.response.status, 200, JSON.stringify(preview.body));
    assertValid(
      validators.success.getPayrollSummary,
      preview.body,
      "getPayrollSummary",
    );
    const previewLine = (preview.body.data as PayLineDto[])[0]!;
    assert.equal(previewLine.employeeId, seed.employee.id);
    const expectedGross = previewLine.grossPaise;
    assert.ok(
      Number.isInteger(expectedGross) && expectedGross > 0,
      `expectedGross=${expectedGross}`,
    );

    // A draft run already claims the three days, so the exit is refused.
    const drafted = await draftRun(token, {
      periodStart: "2026-01-01",
      periodEnd: "2026-01-31",
    });
    assert.equal(drafted.response.status, 200, JSON.stringify(drafted.body));
    const draft = drafted.body.data as PayRunDto;
    assert.equal(draft.lines.length, 1, "the draft pays the three days");
    assert.equal(draft.lines[0]!.grossPaise, expectedGross);

    const draftGrant = await issuePinGrant(
      token,
      "exitPerson",
      seed.employee.id,
    );
    const refused = await exitPerson(
      token,
      seed.employee.id,
      { lastWorkingDate: "2026-01-03", reason: "RESIGNATION" },
      { idempotencyKey: KEY_EXIT_DRAFT, stepUpGrant: draftGrant.grant },
    );
    assert.equal(refused.response.status, 409, JSON.stringify(refused.body));
    assertValid(validators.error, refused.body, "exitPerson over a draft run");
    assert.equal(refused.body.error?.code, "CONFLICT");
    assert.ok(
      refused.body.error?.message?.includes("draft pay run"),
      `message: ${refused.body.error?.message}`,
    );
    assert.equal(await prisma.settlement.count(), 0, "no settlement was written");
    const untouched = await prisma.user_account.findUniqueOrThrow({
      where: { id: seed.employee.id },
    });
    assert.equal(untouched.exited_on, null, "the person was not exited");

    // Voiding the draft releases the days for the settlement to claim.
    const voidGrant = await issuePinGrant(token, "voidPayRun", draft.id);
    const voided = await voidRun(
      token,
      draft.id,
      { reason: "Exit before payroll", version: draft.version },
      { stepUpGrant: voidGrant.grant },
    );
    assert.equal(voided.response.status, 200, JSON.stringify(voided.body));
    assertValid(
      validators.success.voidPayRun,
      voided.body,
      "voidPayRun before exit",
    );

    // The exit now succeeds and claims the three days exactly once.
    const exitGrant = await issuePinGrant(
      token,
      "exitPerson",
      seed.employee.id,
    );
    const exited = await exitPerson(
      token,
      seed.employee.id,
      { lastWorkingDate: "2026-01-03", reason: "RESIGNATION" },
      { idempotencyKey: KEY_EXIT_OK, stepUpGrant: exitGrant.grant },
    );
    assert.equal(exited.response.status, 200, JSON.stringify(exited.body));
    assertValid(validators.success.exitPerson, exited.body, "exitPerson");
    const settlement = exited.body.data as SettlementDto;
    assert.equal(settlement.status, "PENDING");
    assert.equal(settlement.employeeId, seed.employee.id);
    assert.equal(settlement.lastWorkingDate, "2026-01-03");
    assert.equal(settlement.version, 1);
    assert.ok(Number.isInteger(settlement.netPaise));
    assert.equal(
      settlement.netPaise,
      expectedGross,
      "the settlement claims exactly the days the run would have paid",
    );
    const baseItems = settlement.items.filter(
      (item) => item.kind === "BASE_PAY",
    );
    assert.equal(baseItems.length, 3, "one item per settled day");
    assert.deepEqual(
      baseItems.map((item) => item.workDate),
      ["2026-01-01", "2026-01-02", "2026-01-03"],
    );
    assert.equal(
      settlement.items.reduce((total, item) => total + item.amountPaise, 0),
      settlement.netPaise,
      "items sum to the net",
    );

    // Replaying with the same idempotency key returns the stored response
    // and writes nothing twice.
    const replayed = await exitPerson(
      token,
      seed.employee.id,
      { lastWorkingDate: "2026-01-03", reason: "RESIGNATION" },
      { idempotencyKey: KEY_EXIT_OK },
    );
    assert.equal(replayed.response.status, 200, JSON.stringify(replayed.body));
    assert.deepEqual(replayed.body.data, exited.body.data);
    assert.equal(await prisma.settlement.count(), 1, "one settlement row");
    assert.equal(
      await prisma.pay_line_item.count({ where: { voided_at: null } }),
      3,
      "replay does not claim the days again",
    );

    // A brand-new request (new key) is refused: the person is already out.
    const again = await exitPerson(
      token,
      seed.employee.id,
      { lastWorkingDate: "2026-01-03", reason: "RESIGNATION" },
      { idempotencyKey: KEY_EXIT_REPLAY },
    );
    assert.equal(again.response.status, 409, JSON.stringify(again.body));
    assert.equal(again.body.error?.code, "CONFLICT");
    assert.ok(
      again.body.error?.message?.includes("already been exited"),
      `message: ${again.body.error?.message}`,
    );
    assert.equal(await prisma.settlement.count(), 1, "still one settlement");

    // The next pay run cannot pick up a settled day.
    const after = await draftRun(token, {
      periodStart: "2026-01-01",
      periodEnd: "2026-01-31",
    });
    assert.equal(after.response.status, 200, JSON.stringify(after.body));
    assertValid(validators.success.draftPayRun, after.body, "draftPayRun");
    const afterRun = after.body.data as PayRunDto;
    assert.equal(
      afterRun.lines.length,
      0,
      "a fully settled employee gets no pay line",
    );
    assert.equal(afterRun.unmarkedDays, 0, "the ended placement expects no more");

    const lockGrant = await issuePinGrant(token, "lockPayRun", afterRun.id);
    const locked = await lockRun(
      token,
      afterRun.id,
      { version: afterRun.version, acknowledgeUnmarked: true },
      { stepUpGrant: lockGrant.grant },
    );
    assert.equal(locked.response.status, 200, JSON.stringify(locked.body));
    assertValid(validators.success.lockPayRun, locked.body, "lockPayRun");
    const fetched = await fetchRun(token, afterRun.id);
    assert.equal(fetched.response.status, 200, JSON.stringify(fetched.body));
    assert.equal(
      (fetched.body.data as PayRunDto).lines.length,
      0,
      "the locked run still pays nothing for settled days",
    );

    // The settlement keeps the only live claim on those days; the voided
    // draft's rows stay, marked void, exactly as voidPayRun left them.
    const dayIds = (
      await prisma.attendance_day.findMany({ select: { id: true } })
    ).map((day) => day.id);
    const liveClaims = await prisma.pay_line_item.findMany({
      where: { attendance_day_id: { in: dayIds }, voided_at: null },
    });
    assert.equal(liveClaims.length, 3, "each day is claimed exactly once");
    for (const row of liveClaims) {
      assert.equal(row.settlement_id, settlement.id, "claimed by the settlement");
      assert.equal(row.pay_line_id, null, "never claimed by a pay line");
    }
    const voidedDraftClaims = await prisma.pay_line_item.findMany({
      where: { attendance_day_id: { in: dayIds }, voided_at: { not: null } },
    });
    assert.equal(
      voidedDraftClaims.length,
      3,
      "the voided draft's claims stay voided",
    );
    for (const row of voidedDraftClaims) {
      assert.equal(row.settlement_id, null, "not claimed by the settlement");
      assert.notEqual(row.pay_line_id, null, "they belonged to the draft");
    }
    assert.equal(
      await prisma.pay_line.count({ where: { status: { not: "VOID" } } }),
      0,
      "no live pay line was ever created for the settled days",
    );
    assert.equal(
      await prisma.outbox_event.count(),
      0,
      "no payslip job was enqueued",
    );
  });
});

test("T33-02 exit before a marked day is refused", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    await enrollPin(token);
    const seed = await seedWorkforce(prisma, orgId);
    await createMonthDays(prisma, orgId, admin.id, seed, "2026-01", 10);

    const grant = await issuePinGrant(token, "exitPerson", seed.employee.id);
    const refused = await exitPerson(
      token,
      seed.employee.id,
      { lastWorkingDate: "2026-01-05", reason: "RESIGNATION" },
      { idempotencyKey: KEY_EXIT_CONFLICT, stepUpGrant: grant.grant },
    );
    assert.equal(refused.response.status, 409, JSON.stringify(refused.body));
    assertValid(
      validators.error,
      refused.body,
      "exitPerson before a marked day",
    );
    assert.equal(refused.body.error?.code, "CONFLICT");
    assert.ok(
      refused.body.error?.message?.includes("after the last working date"),
      `message: ${refused.body.error?.message}`,
    );

    // Nothing changed: no settlement, no exit date, no ended placement.
    assert.equal(await prisma.settlement.count(), 0);
    const person = await prisma.user_account.findUniqueOrThrow({
      where: { id: seed.employee.id },
    });
    assert.equal(person.exited_on, null);
    assert.equal(person.version, 1);
    const placement = await prisma.placement.findUniqueOrThrow({
      where: { id: seed.placement.id },
    });
    assert.equal(placement.end_date, null);
    assert.equal(placement.version, 1);
    assert.equal(await prisma.attendance_day.count(), 10);

    // The refusal is audited.
    const denied = await prisma.security_audit_log.findMany({
      where: { action: "people.exit", result: "DENY" },
    });
    assert.ok(
      denied.some(
        (row) =>
          row.entity_id === seed.employee.id &&
          String(row.metadata && JSON.stringify(row.metadata)).includes(
            "attendance_after_last_working_date",
          ),
      ),
      "the refusal is written to the security audit log",
    );

    // The matching last working date is accepted.
    const okGrant = await issuePinGrant(token, "exitPerson", seed.employee.id);
    const exited = await exitPerson(
      token,
      seed.employee.id,
      { lastWorkingDate: "2026-01-10", reason: "RESIGNATION" },
      { idempotencyKey: randomUUID(), stepUpGrant: okGrant.grant },
    );
    assert.equal(exited.response.status, 200, JSON.stringify(exited.body));
    assertValid(validators.success.exitPerson, exited.body, "exitPerson");
    assert.equal(
      (exited.body.data as SettlementDto).lastWorkingDate,
      "2026-01-10",
    );
  });
});

test("T33-03 history remains", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    await enrollPin(token);
    const seed = await seedWorkforce(prisma, orgId);
    await createMonthDays(prisma, orgId, admin.id, seed, "2026-01", 3);
    const attendanceBefore = await prisma.attendance_day.findMany({
      orderBy: { work_date: "asc" },
    });
    assert.equal(attendanceBefore.length, 3);

    const grant = await issuePinGrant(token, "exitPerson", seed.employee.id);
    const exited = await exitPerson(
      token,
      seed.employee.id,
      { lastWorkingDate: "2026-01-03", reason: "CONTRACT_END", note: "Contract over" },
      { idempotencyKey: randomUUID(), stepUpGrant: grant.grant },
    );
    assert.equal(exited.response.status, 200, JSON.stringify(exited.body));
    const settlement = exited.body.data as SettlementDto;

    // The placement ends; it is never deleted or voided.
    const placement = await prisma.placement.findUniqueOrThrow({
      where: { id: seed.placement.id },
    });
    assert.equal(
      placement.end_date?.toISOString().slice(0, 10),
      "2026-01-03",
      "the placement ends on the last working date",
    );
    assert.equal(placement.end_reason, "CONTRACT_END");
    assert.equal(placement.voided_at, null);
    assert.equal(placement.version, 2, "ending bumps the version");

    // Every attendance row survives with its rate snapshot untouched.
    const attendanceAfter = await prisma.attendance_day.findMany({
      orderBy: { work_date: "asc" },
    });
    assert.equal(attendanceAfter.length, 3, "attendance history remains");
    assert.deepEqual(
      attendanceAfter.map((row) => [
        row.work_date.toISOString().slice(0, 10),
        row.status,
        row.cost_rate_paise,
        row.other_allowance_paise,
        row.version,
      ]),
      attendanceBefore.map((row) => [
        row.work_date.toISOString().slice(0, 10),
        row.status,
        row.cost_rate_paise,
        row.other_allowance_paise,
        row.version,
      ]),
      "rates and versions are unchanged by the exit",
    );

    // The person remains, flagged as exited from the last working date.
    const person = await prisma.user_account.findUniqueOrThrow({
      where: { id: seed.employee.id },
    });
    assert.equal(person.status, "ACTIVE");
    assert.equal(person.exited_on?.toISOString().slice(0, 10), "2026-01-03");
    assert.equal(person.version, 2);

    // The settlement keeps its frozen snapshot.
    const row = await prisma.settlement.findUniqueOrThrow({
      where: { id: settlement.id },
    });
    assert.equal(row.status, "PENDING");
    assert.equal(row.version, 1);
    const snapshot = row.snapshot as { items: PayItemDto[]; reason: string };
    assert.equal(snapshot.reason, "CONTRACT_END");
    assert.equal(snapshot.items.length, 3);
    assert.equal(
      Number(row.net_paise),
      snapshot.items.reduce((total, item) => total + item.amountPaise, 0),
    );

    // The exit is audited.
    const allowed = await prisma.security_audit_log.findMany({
      where: { action: "people.exit", result: "ALLOW" },
    });
    assert.ok(
      allowed.some((entry) => entry.entity_id === seed.employee.id),
      "the exit is written to the security audit log",
    );

    // The profile still reads, now reporting the exit date.
    const fetched = await fetchPerson(token, seed.employee.id);
    assert.equal(fetched.response.status, 200, JSON.stringify(fetched.body));
    assertValid(validators.success.getPerson, fetched.body, "getPerson");
    const dto = fetched.body.data as {
      status: string;
      exitedOn?: string;
      version: number;
    };
    assert.equal(dto.status, "ACTIVE");
    assert.equal(dto.exitedOn, "2026-01-03");
    assert.equal(dto.version, 2);

    // Settlement reads back through its own operation.
    const fetchedSettlement = await fetchSettlement(token, settlement.id);
    assert.equal(
      fetchedSettlement.response.status,
      200,
      JSON.stringify(fetchedSettlement.body),
    );
    assertValid(
      validators.success.getSettlement,
      fetchedSettlement.body,
      "getSettlement",
    );
    assert.deepEqual(fetchedSettlement.body.data, exited.body.data);

    // History blocks a hard delete: HAS_HISTORY, nothing removed.
    const deleteGrant = await issuePinGrant(
      token,
      "deleteTestPerson",
      seed.employee.id,
    );
    const deleted = await removePerson(token, seed.employee.id, {
      idempotencyKey: KEY_DELETE,
      stepUpGrant: deleteGrant.grant,
    });
    assert.equal(deleted.response.status, 409, JSON.stringify(deleted.body));
    assertValid(validators.error, deleted.body, "deleteTestPerson");
    assert.equal(deleted.body.error?.code, "HAS_HISTORY");
    assert.equal(
      await prisma.user_account.count({ where: { id: seed.employee.id } }),
      1,
      "the person still exists",
    );
    assert.equal(await prisma.attendance_day.count(), 3);
    assert.equal(await prisma.settlement.count(), 1);
    assert.equal(await prisma.placement.count(), 1);
  });
});

test("T33-04 operations role matrix invalid input step-up and replay", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    const admin = tokens.ADMIN;
    const superAdmin = tokens.SUPER_ADMIN;
    await enrollPin(admin.token);
    await enrollPin(superAdmin.token);

    const seedA = await seedWorkforce(prisma, orgId);
    const seedB = await seedWorkforce(prisma, orgId);

    // A second organisation proves cross-organisation ids answer 404.
    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T33 Other ${otherOrgId}` },
    });
    const otherAdmin = await createUser(prisma, otherOrgId, "ADMIN");
    const otherToken = await loginUser(otherAdmin);

    const exitBody = {
      lastWorkingDate: "2026-01-31",
      reason: "RESIGNATION",
    };
    const finaliseBody = { reason: "Snapshot confirmed", version: 1 };
    const payBody = {
      paidOn: "2026-01-31",
      reference: "UTR-SETTLE-1",
      version: 2,
    };

    // Every forbidden role is refused on every operation.
    for (const role of ["SUPERVISOR", "EMPLOYEE", "VIEWER"] as TestRole[]) {
      await expectDeniedRole(role, tokens[role].token, "exitPerson", () =>
        exitPerson(tokens[role].token, seedA.employee.id, exitBody),
      );
      await expectDeniedRole(
        role,
        tokens[role].token,
        "getSettlement",
        () => fetchSettlement(tokens[role].token, randomUUID()),
      );
      await expectDeniedRole(
        role,
        tokens[role].token,
        "finaliseSettlement",
        () =>
          finaliseSettlement(tokens[role].token, randomUUID(), finaliseBody),
      );
      await expectDeniedRole(role, tokens[role].token, "paySettlement", () =>
        paySettlement(tokens[role].token, randomUUID(), payBody),
      );
    }

    // Invalid input is rejected before any handler runs.
    const missingDate = await exitPerson(admin.token, seedA.employee.id, {
      reason: "RESIGNATION",
    });
    assert.equal(
      missingDate.response.status,
      400,
      JSON.stringify(missingDate.body),
    );
    assert.equal(missingDate.body.error?.code, "VALIDATION_FAILED");
    assertValid(validators.error, missingDate.body, "exitPerson without date");

    const badReason = await exitPerson(admin.token, seedA.employee.id, {
      ...exitBody,
      reason: "FIRED",
    });
    assert.equal(badReason.response.status, 400, JSON.stringify(badReason.body));

    const badDate = await exitPerson(admin.token, seedA.employee.id, {
      ...exitBody,
      lastWorkingDate: "31-01-2026",
    });
    assert.equal(badDate.response.status, 400, JSON.stringify(badDate.body));

    const badParams = await fetchSettlement(admin.token, "not-a-uuid");
    assert.equal(badParams.response.status, 400, JSON.stringify(badParams.body));
    assert.equal(badParams.body.error?.code, "VALIDATION_FAILED");
    assertValid(validators.error, badParams.body, "getSettlement bad id");

    const blankReason = await finaliseSettlement(
      admin.token,
      randomUUID(),
      { reason: "   ", version: 1 },
    );
    assert.equal(
      blankReason.response.status,
      400,
      JSON.stringify(blankReason.body),
    );

    const missingVersion = await finaliseSettlement(
      admin.token,
      randomUUID(),
      { reason: "Snapshot confirmed" },
    );
    assert.equal(
      missingVersion.response.status,
      400,
      JSON.stringify(missingVersion.body),
    );

    const badPaidOn = await paySettlement(admin.token, randomUUID(), {
      ...payBody,
      paidOn: "not-a-date",
    });
    assert.equal(badPaidOn.response.status, 400, JSON.stringify(badPaidOn.body));

    const beforeStart = await issuePinGrant(
      admin.token,
      "exitPerson",
      seedB.employee.id,
    );
    const tooEarly = await exitPerson(
      admin.token,
      seedB.employee.id,
      { lastWorkingDate: "2025-12-01", reason: "RESIGNATION" },
      { stepUpGrant: beforeStart.grant },
    );
    assert.equal(tooEarly.response.status, 400, JSON.stringify(tooEarly.body));
    assert.equal(tooEarly.body.error?.code, "VALIDATION_FAILED");
    assert.equal(
      tooEarly.body.error?.fields?.[0]?.path,
      "lastWorkingDate",
      JSON.stringify(tooEarly.body.error?.fields),
    );

    // A step-up grant is required for exit, finalise and pay.
    const noGrantExit = await exitPerson(admin.token, seedB.employee.id, {
      lastWorkingDate: "2026-01-31",
      reason: "RESIGNATION",
    });
    assert.equal(
      noGrantExit.response.status,
      412,
      JSON.stringify(noGrantExit.body),
    );
    assert.equal(noGrantExit.body.error?.code, "STEP_UP_REQUIRED");
    assertValid(validators.error, noGrantExit.body, "exitPerson without grant");
    assert.equal(await prisma.settlement.count(), 0);

    // Exit employee A for real (both admins may perform the operation).
    const exitGrantA = await issuePinGrant(
      admin.token,
      "exitPerson",
      seedA.employee.id,
    );
    const exitedA = await exitPerson(
      admin.token,
      seedA.employee.id,
      exitBody,
      { idempotencyKey: KEY_EXIT_OK, stepUpGrant: exitGrantA.grant },
    );
    assert.equal(exitedA.response.status, 200, JSON.stringify(exitedA.body));
    assertValid(validators.success.exitPerson, exitedA.body, "exitPerson ADMIN");
    const settlementA = exitedA.body.data as SettlementDto;

    const saGrant = await issuePinGrant(
      superAdmin.token,
      "exitPerson",
      seedB.employee.id,
    );
    const exitedB = await exitPerson(
      superAdmin.token,
      seedB.employee.id,
      { lastWorkingDate: "2026-01-31", reason: "TERMINATION" },
      { stepUpGrant: saGrant.grant },
    );
    assert.equal(exitedB.response.status, 200, JSON.stringify(exitedB.body));
    assertValid(
      validators.success.exitPerson,
      exitedB.body,
      "exitPerson SUPER_ADMIN",
    );
    const settlementB = exitedB.body.data as SettlementDto;
    assert.equal(await prisma.settlement.count(), 2);

    // Same key, different body: IDEMPOTENCY_CONFLICT, nothing changes.
    const conflicting = await exitPerson(
      admin.token,
      seedA.employee.id,
      { lastWorkingDate: "2026-01-30", reason: "RESIGNATION" },
      { idempotencyKey: KEY_EXIT_OK },
    );
    assert.equal(
      conflicting.response.status,
      409,
      JSON.stringify(conflicting.body),
    );
    assert.equal(conflicting.body.error?.code, "IDEMPOTENCY_CONFLICT");
    assertValid(validators.error, conflicting.body, "exitPerson replay conflict");
    assert.equal(await prisma.settlement.count(), 2);

    // getSettlement serves admins and refuses everyone else.
    const fetched = await fetchSettlement(admin.token, settlementA.id);
    assert.equal(fetched.response.status, 200, JSON.stringify(fetched.body));
    assertValid(
      validators.success.getSettlement,
      fetched.body,
      "getSettlement",
    );
    assert.deepEqual(fetched.body.data, exitedA.body.data);
    const saFetched = await fetchSettlement(superAdmin.token, settlementA.id);
    assert.equal(saFetched.response.status, 200, JSON.stringify(saFetched.body));

    // Cross-organisation ids answer 404, never 403.
    const foreignGet = await fetchSettlement(otherToken, settlementA.id);
    assert.equal(foreignGet.response.status, 404, JSON.stringify(foreignGet.body));
    assert.equal(foreignGet.body.error?.code, "NOT_FOUND");
    assertValid(validators.error, foreignGet.body, "getSettlement cross-org");
    const foreignExit = await exitPerson(otherToken, seedA.employee.id, exitBody);
    assert.equal(
      foreignExit.response.status,
      404,
      JSON.stringify(foreignExit.body),
    );

    // finaliseSettlement: step-up precondition, stale version, then success.
    const noGrantFinalise = await finaliseSettlement(
      admin.token,
      settlementA.id,
      finaliseBody,
      { idempotencyKey: randomUUID() },
    );
    assert.equal(
      noGrantFinalise.response.status,
      412,
      JSON.stringify(noGrantFinalise.body),
    );
    assert.equal(noGrantFinalise.body.error?.code, "STEP_UP_REQUIRED");
    assertValid(
      validators.error,
      noGrantFinalise.body,
      "finaliseSettlement without grant",
    );

    const staleFinaliseGrant = await issuePinGrant(
      admin.token,
      "finaliseSettlement",
      settlementA.id,
    );
    const staleFinalise = await finaliseSettlement(
      admin.token,
      settlementA.id,
      { reason: "Snapshot confirmed", version: settlementA.version + 1 },
      { idempotencyKey: randomUUID(), stepUpGrant: staleFinaliseGrant.grant },
    );
    assert.equal(
      staleFinalise.response.status,
      412,
      JSON.stringify(staleFinalise.body),
    );
    assert.equal(staleFinalise.body.error?.code, "VERSION_CONFLICT");

    const finaliseGrant = await issuePinGrant(
      admin.token,
      "finaliseSettlement",
      settlementA.id,
    );
    const finalised = await finaliseSettlement(
      admin.token,
      settlementA.id,
      finaliseBody,
      { idempotencyKey: KEY_FINALISE, stepUpGrant: finaliseGrant.grant },
    );
    assert.equal(finalised.response.status, 200, JSON.stringify(finalised.body));
    assertValid(
      validators.success.finaliseSettlement,
      finalised.body,
      "finaliseSettlement",
    );
    const finalisedDto = finalised.body.data as SettlementDto;
    assert.equal(finalisedDto.status, "FINALISED");
    assert.equal(finalisedDto.version, settlementA.version + 1);
    assert.deepEqual(finalisedDto.items, settlementA.items, "snapshot frozen");
    assert.equal(finalisedDto.netPaise, settlementA.netPaise);

    // Replay returns the stored response and enqueues no second PDF job.
    const finaliseReplay = await finaliseSettlement(
      admin.token,
      settlementA.id,
      finaliseBody,
      { idempotencyKey: KEY_FINALISE },
    );
    assert.equal(
      finaliseReplay.response.status,
      200,
      JSON.stringify(finaliseReplay.body),
    );
    assert.deepEqual(finaliseReplay.body.data, finalised.body.data);
    assert.equal(
      await prisma.outbox_event.count(),
      1,
      "one settlement PDF job",
    );
    const event = await prisma.outbox_event.findFirstOrThrow({
      where: { event_type: "settlement.pdf" },
    });
    assert.equal(event.aggregate_id, settlementA.id);
    assert.equal(event.status, "PENDING");

    // A second finalise is refused: only PENDING settlements finalise.
    const secondFinaliseGrant = await issuePinGrant(
      admin.token,
      "finaliseSettlement",
      settlementA.id,
    );
    const secondFinalise = await finaliseSettlement(
      admin.token,
      settlementA.id,
      finaliseBody,
      { idempotencyKey: KEY_FINALISE_SECOND, stepUpGrant: secondFinaliseGrant.grant },
    );
    assert.equal(
      secondFinalise.response.status,
      409,
      JSON.stringify(secondFinalise.body),
    );
    assert.equal(secondFinalise.body.error?.code, "CONFLICT");

    // The worker renders the settlement statement from the frozen snapshot.
    await drainOutbox(prisma);
    const done = await prisma.outbox_event.findFirstOrThrow({
      where: { event_type: "settlement.pdf" },
    });
    assert.equal(done.status, "DONE", done.last_error ?? "");
    const file = await prisma.file_object.findFirstOrThrow({
      where: { entity_type: "settlement", entity_id: settlementA.id },
    });
    assert.equal(file.kind, "SETTLEMENT");
    assert.equal(file.content_type, "application/pdf");
    assert.equal(file.status, "READY");
    const afterFinalise = (await fetchSettlement(admin.token, settlementA.id))
      .body.data as SettlementDto;
    assert.equal(afterFinalise.fileId, file.id, "the settlement links its file");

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
      text.includes(`Net settlement (paise): ${settlementA.netPaise}`),
      `PDF net equals the settlement:\n${text}`,
    );
    assert.ok(
      text.includes(settlementA.lastWorkingDate),
      "PDF names the last working date",
    );
    for (const item of settlementA.items) {
      const expected = `ITEM ${item.kind} ${item.workDate ?? "-"} ${item.amountPaise}`;
      assert.ok(
        text.includes(expected),
        `PDF contains item line "${expected}":\n${text}`,
      );
    }

    // paySettlement: step-up precondition, stale version, then success.
    const pendingGrant = await issuePinGrant(
      admin.token,
      "paySettlement",
      settlementB.id,
    );
    const pendingPay = await paySettlement(
      admin.token,
      settlementB.id,
      { paidOn: "2026-01-31", reference: "UTR-SETTLE-2", version: 1 },
      { idempotencyKey: KEY_PAY_PENDING, stepUpGrant: pendingGrant.grant },
    );
    assert.equal(
      pendingPay.response.status,
      409,
      JSON.stringify(pendingPay.body),
    );
    assert.equal(pendingPay.body.error?.code, "CONFLICT");
    assert.ok(
      pendingPay.body.error?.message?.includes("finalised"),
      `message: ${pendingPay.body.error?.message}`,
    );

    const noGrantPay = await paySettlement(
      admin.token,
      settlementA.id,
      { paidOn: "2026-01-31", reference: "UTR-SETTLE-1", version: 2 },
      { idempotencyKey: randomUUID() },
    );
    assert.equal(
      noGrantPay.response.status,
      412,
      JSON.stringify(noGrantPay.body),
    );
    assert.equal(noGrantPay.body.error?.code, "STEP_UP_REQUIRED");

    const stalePayGrant = await issuePinGrant(
      admin.token,
      "paySettlement",
      settlementA.id,
    );
    const stalePay = await paySettlement(
      admin.token,
      settlementA.id,
      { paidOn: "2026-01-31", reference: "UTR-SETTLE-1", version: 1 },
      { idempotencyKey: randomUUID(), stepUpGrant: stalePayGrant.grant },
    );
    assert.equal(stalePay.response.status, 412, JSON.stringify(stalePay.body));
    assert.equal(stalePay.body.error?.code, "VERSION_CONFLICT");

    const payGrant = await issuePinGrant(
      admin.token,
      "paySettlement",
      settlementA.id,
    );
    const paid = await paySettlement(
      admin.token,
      settlementA.id,
      { paidOn: "2026-01-31", reference: "UTR-SETTLE-1", version: 2 },
      { idempotencyKey: KEY_PAY, stepUpGrant: payGrant.grant },
    );
    assert.equal(paid.response.status, 200, JSON.stringify(paid.body));
    assertValid(validators.success.paySettlement, paid.body, "paySettlement");
    const paidDto = paid.body.data as SettlementDto;
    assert.equal(paidDto.status, "PAID");
    assert.equal(paidDto.version, 3);
    assert.equal(paidDto.netPaise, settlementA.netPaise, "money is unchanged");
    assert.deepEqual(paidDto.items, settlementA.items);

    const payReplay = await paySettlement(
      admin.token,
      settlementA.id,
      { paidOn: "2026-01-31", reference: "UTR-SETTLE-1", version: 2 },
      { idempotencyKey: KEY_PAY },
    );
    assert.equal(payReplay.response.status, 200, JSON.stringify(payReplay.body));
    assert.deepEqual(payReplay.body.data, paid.body.data);
    assert.equal(await prisma.outbox_event.count(), 1, "pay enqueues nothing");

    const secondPayGrant = await issuePinGrant(
      admin.token,
      "paySettlement",
      settlementA.id,
    );
    const secondPay = await paySettlement(
      admin.token,
      settlementA.id,
      { paidOn: "2026-01-31", reference: "UTR-SETTLE-1-AGAIN", version: 3 },
      { idempotencyKey: KEY_PAY_SECOND, stepUpGrant: secondPayGrant.grant },
    );
    assert.equal(secondPay.response.status, 409, JSON.stringify(secondPay.body));
    assert.equal(secondPay.body.error?.code, "CONFLICT");

    const row = await prisma.settlement.findUniqueOrThrow({
      where: { id: settlementA.id },
    });
    assert.equal(row.status, "PAID");
    assert.equal(row.payment_reference, "UTR-SETTLE-1");
    assert.equal(
      row.paid_at?.toISOString().slice(0, 10),
      "2026-01-31",
      "paidAt reports the payment date",
    );
    assert.equal(row.version, 3, "the refused attempts changed nothing");
    assert.equal(
      Number(row.net_paise),
      settlementA.netPaise,
      "the settlement never reprices",
    );

    // Every operation left its audit trail.
    const actions = await prisma.security_audit_log.findMany({
      where: { result: "ALLOW" },
      select: { action: true },
    });
    const seen = new Set(actions.map((entry) => entry.action));
    for (const action of [
      "people.exit",
      "settlement.finalise",
      "settlement.pay",
    ]) {
      assert.ok(seen.has(action), `audit action ${action} was written`);
    }
  });
});

test("T33-05 login is blocked after the last working date", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    await enrollPin(token);

    const seedToday = await seedWorkforce(prisma, orgId);
    const seedYesterday = await seedWorkforce(prisma, orgId);

    // An employee who exits today can still sign in today.
    const todayGrant = await issuePinGrant(
      token,
      "exitPerson",
      seedToday.employee.id,
    );
    const exitedToday = await exitPerson(
      token,
      seedToday.employee.id,
      { lastWorkingDate: istDateOffset(0), reason: "RESIGNATION" },
      { idempotencyKey: KEY_EXIT_TODAY, stepUpGrant: todayGrant.grant },
    );
    assert.equal(
      exitedToday.response.status,
      200,
      JSON.stringify(exitedToday.body),
    );
    const stillToday = await invoke(
      login as Handler,
      makeRequest("POST", "/auth/login", {
        body: {
          identifier: seedToday.employee.email,
          password: seedToday.employee.password,
          deviceId: `device-${seedToday.employee.id}-after`,
          sharedDevice: false,
        },
      }),
    );
    assert.equal(
      stillToday.response.status,
      200,
      `login still works on the last working date: ${JSON.stringify(stillToday.body)}`,
    );

    // An employee whose last working date has passed cannot sign in.
    const yesterdayToken = await loginUser(
      seedYesterday.employee,
      `device-${seedYesterday.employee.id}-before`,
    );
    const yesterdayGrant = await issuePinGrant(
      token,
      "exitPerson",
      seedYesterday.employee.id,
    );
    const exitedYesterday = await exitPerson(
      token,
      seedYesterday.employee.id,
      { lastWorkingDate: istDateOffset(-1), reason: "TERMINATION" },
      { idempotencyKey: KEY_EXIT_YESTERDAY, stepUpGrant: yesterdayGrant.grant },
    );
    assert.equal(
      exitedYesterday.response.status,
      200,
      JSON.stringify(exitedYesterday.body),
    );

    const blocked = await invoke(
      login as Handler,
      makeRequest("POST", "/auth/login", {
        body: {
          identifier: seedYesterday.employee.email,
          password: seedYesterday.employee.password,
          deviceId: `device-${seedYesterday.employee.id}-after`,
          sharedDevice: false,
        },
      }),
    );
    assert.equal(
      blocked.response.status,
      401,
      `login is refused after the last working date: ${JSON.stringify(blocked.body)}`,
    );
    assert.equal(blocked.body.error?.code, "UNAUTHENTICATED");
    assertValid(validators.error, blocked.body, "login after exit");

    // A session opened before the exit stops working after that date too.
    const me = await invoke(
      getMe as Handler,
      makeRequest("GET", "/me", { token: yesterdayToken }),
    );
    assert.equal(
      me.response.status,
      401,
      `the pre-exit session is refused: ${JSON.stringify(me.body)}`,
    );
    assert.equal(me.body.error?.code, "UNAUTHENTICATED");
  });
});
