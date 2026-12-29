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

import { PATCH as correctDayHandler } from "../src/app/api/mobile/v1/attendance/days/[id]/route";
import { GET as getDayHistoryHandler } from "../src/app/api/mobile/v1/attendance/days/[id]/history/route";
import { GET as getAttendanceReportHandler } from "../src/app/api/mobile/v1/attendance/report/route";
import { POST as exportAttendanceHandler } from "../src/app/api/mobile/v1/attendance/report/export/route";
import { POST as login } from "../src/app/api/mobile/v1/auth/login/route";
import { POST as setPin } from "../src/app/api/mobile/v1/me/step-up/pin/route";
import { POST as stepUpVerify } from "../src/app/api/mobile/v1/me/step-up/verify/route";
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
const BUCKET = "t25-private-bucket";

process.env.AUTH_SECRET ??= "t25-test-secret-0123456789abcdef";

const ROLES = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "EMPLOYEE",
  "VIEWER",
] as const;
type TestRole = (typeof ROLES)[number];

const MONTH = "2026-02";
const DAY1 = "2026-02-02"; // Monday
const DAY2 = "2026-02-03"; // Tuesday
const DAY3 = "2026-02-04"; // Wednesday
const HOLIDAY_DATE = "2026-02-10"; // Tuesday
const SUNDAY = "2026-02-08";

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
  process.env.FILE_STORAGE_ACCESS_KEY_ID = "t25-access-key";
  process.env.FILE_STORAGE_SECRET_ACCESS_KEY = "t25-secret-key";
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
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T25 tests",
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
  const name = `erp_t25_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
      data: { id: orgId, name: `T25 Organization ${orgId}` },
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
  const email = `t25-${id}@example.test`;
  const password = "Password123!";
  const name = fullName ?? `T25 ${role}`;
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
      correctDay: success("/attendance/days/{id}", "patch"),
      getDayHistory: success("/attendance/days/{id}/history", "get"),
      getAttendanceReport: success("/attendance/report", "get"),
      exportAttendance: success("/attendance/report/export", "post"),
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
    "x-forwarded-for": "203.0.113.95",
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
  name = "T25 Site",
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
      code: `T25_${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`,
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
      cost_rate_paise: BigInt(80000),
      bill_rate_paise: BigInt(120000),
      night_allowance_paise: input.isNightShift ? BigInt(10000) : BigInt(0),
      other_allowance_paise: BigInt(5000),
      marked_by_id: input.markedById,
      mark_source: "WEB",
      version: input.version ?? 1,
    },
  });
}

async function createLockedRun(
  prisma: TestPrisma,
  orgId: string,
  lockedBy: string,
) {
  return prisma.pay_run.create({
    data: {
      org_id: orgId,
      period_start: dateOnly("2026-02-01"),
      period_end: dateOnly("2026-02-28"),
      status: "LOCKED",
      policy_snapshot: {},
      locked_at: new Date(),
      locked_by: lockedBy,
    },
  });
}

type AttendanceDayDto = {
  id: string;
  employeeId: string;
  placementId: string;
  workDate: string;
  status: string;
  isNightShift: boolean;
  version: number;
  paid: boolean;
  billed: boolean;
};

type CorrectResult = {
  day: AttendanceDayDto;
  payEffect: "NONE" | "NEXT_RUN";
  billEffect: "NONE" | "CREDIT_NOTE_DUE" | "ADJUSTMENT_DUE";
};

type ChangeDto = {
  actorName: string;
  reason: string;
  oldValues: Record<string, unknown>;
  newValues: Record<string, unknown>;
  createdAt: string;
};

type ReportRow = {
  employeeId: string;
  name: string;
  present: number;
  halfDay: number;
  wfh: number;
  leave: number;
  absent: number;
  holiday: number;
  weeklyOff: number;
  unmarked: number;
};

type FileRef = { fileId: string; status: "PENDING" | "READY" };

function correctBody(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    status: "ABSENT",
    isNightShift: false,
    reason: "Correction from the site supervisor",
    version: 1,
    ...overrides,
  };
}

async function patchDay(
  token: string | undefined,
  dayId: string,
  body: unknown,
  options: { idempotencyKey?: string; stepUpGrant?: string } = {},
): Promise<ApiResult> {
  return invoke(
    correctDayHandler as Handler,
    makeRequest("PATCH", `/attendance/days/${dayId}`, {
      token,
      body,
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
      stepUpGrant: options.stepUpGrant,
    }),
    { id: dayId },
  );
}

async function fetchHistory(
  token: string | undefined,
  dayId: string,
  query = "",
): Promise<ApiResult> {
  return invoke(
    getDayHistoryHandler as Handler,
    makeRequest("GET", `/attendance/days/${dayId}/history${query}`, { token }),
    { id: dayId },
  );
}

async function fetchReport(
  token: string | undefined,
  query: string,
): Promise<ApiResult> {
  return invoke(
    getAttendanceReportHandler as Handler,
    makeRequest("GET", `/attendance/report?${query}`, { token }),
  );
}

async function postExport(
  token: string,
  body: unknown,
  idempotencyKey = randomUUID(),
): Promise<ApiResult> {
  return invoke(
    exportAttendanceHandler as Handler,
    makeRequest("POST", "/attendance/report/export", {
      token,
      body,
      idempotencyKey,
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
  "present",
  "halfDay",
  "wfh",
  "leave",
  "absent",
  "holiday",
  "weeklyOff",
  "unmarked",
] as const;

test("T25-01 supervisor cannot correct a locked day", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId);
    const supervisor = await createUser(prisma, orgId, "SUPERVISOR");
    const token = await loginUser(supervisor);
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const placement = await createPlacement(prisma, orgId, {
      employeeId: employee.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: supervisor.id,
    });
    const day = await createDay(prisma, orgId, {
      employeeId: employee.id,
      placementId: placement.id,
      date: DAY1,
      markedById: supervisor.id,
      status: "PRESENT",
    });
    await createLockedRun(prisma, orgId, supervisor.id);

    const result = await patchDay(token, day.id, correctBody());
    assert.equal(result.response.status, 422, JSON.stringify(result.body));
    assertValid(validators.error, result.body, "T25-01 locked correction");
    assert.equal(result.body.error?.code, "BUSINESS_RULE");
    assert.equal(
      result.body.error?.details?.code,
      "PERIOD_LOCKED",
      "locked period is reported as PERIOD_LOCKED",
    );

    const stored = await prisma.attendance_day.findUniqueOrThrow({
      where: { id: day.id },
    });
    assert.equal(stored.status, "PRESENT");
    assert.equal(stored.version, 1);

    const changes = await prisma.attendance_change.count({
      where: { attendance_day_id: day.id },
    });
    assert.equal(changes, 0, "a refused correction appends no change");
  });
});

test("T25-02 history keeps old and new values", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId);
    const admin = await createUser(prisma, orgId, "ADMIN", "History Admin");
    const token = await loginUser(admin);
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const placement = await createPlacement(prisma, orgId, {
      employeeId: employee.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: admin.id,
    });
    const day = await createDay(prisma, orgId, {
      employeeId: employee.id,
      placementId: placement.id,
      date: DAY1,
      markedById: admin.id,
      status: "PRESENT",
    });

    const first = await patchDay(
      token,
      day.id,
      correctBody({ status: "ABSENT", version: 1, reason: "Wrong day marked" }),
    );
    assert.equal(first.response.status, 200, JSON.stringify(first.body));
    assertValid(validators.success.correctDay, first.body, "correctDay first");
    const firstData = first.body.data as CorrectResult;
    assert.equal(firstData.day.status, "ABSENT");
    assert.equal(firstData.day.version, 2);
    assert.equal(firstData.payEffect, "NONE");
    assert.equal(firstData.billEffect, "NONE");

    const second = await patchDay(
      token,
      day.id,
      correctBody({ status: "HALF_DAY", version: 2, reason: "Half day worked" }),
    );
    assert.equal(second.response.status, 200, JSON.stringify(second.body));
    assertValid(validators.success.correctDay, second.body, "correctDay second");
    assert.equal((second.body.data as CorrectResult).day.version, 3);

    const history = await fetchHistory(token, day.id);
    assert.equal(history.response.status, 200, JSON.stringify(history.body));
    assertValid(
      validators.success.getDayHistory,
      history.body,
      "getDayHistory",
    );
    const changes = history.body.data as ChangeDto[];
    assert.equal(changes.length, 2);
    assert.equal(changes[0]!.actorName, "History Admin");
    assert.equal(changes[0]!.reason, "Wrong day marked");
    assert.equal(changes[0]!.oldValues.status, "PRESENT");
    assert.equal(changes[0]!.newValues.status, "ABSENT");
    assert.equal(changes[1]!.oldValues.status, "ABSENT");
    assert.equal(changes[1]!.newValues.status, "HALF_DAY");
    assert.ok(!Number.isNaN(Date.parse(changes[0]!.createdAt)));

    const storedChanges = await prisma.attendance_change.findMany({
      where: { attendance_day_id: day.id },
      orderBy: { created_at: "asc" },
    });
    assert.equal(storedChanges.length, 2);
    assert.equal(storedChanges[0]!.actor_id, admin.id);
    assert.equal(
      (storedChanges[0]!.old_values as { status: string }).status,
      "PRESENT",
    );
    assert.equal(
      (storedChanges[0]!.new_values as { status: string }).status,
      "ABSENT",
    );
  });
});

test("T25-03 CSV with commas and newlines parses back", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId);
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    const employeeA = await createUser(
      prisma,
      orgId,
      "EMPLOYEE",
      'Doe, Jane "JD"',
    );
    const employeeB = await createUser(
      prisma,
      orgId,
      "EMPLOYEE",
      "Line\nBreak",
    );
    const placementA = await createPlacement(prisma, orgId, {
      employeeId: employeeA.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: admin.id,
    });
    const placementB = await createPlacement(prisma, orgId, {
      employeeId: employeeB.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: admin.id,
    });
    await createDay(prisma, orgId, {
      employeeId: employeeA.id,
      placementId: placementA.id,
      date: DAY1,
      markedById: admin.id,
      status: "PRESENT",
    });
    await createDay(prisma, orgId, {
      employeeId: employeeA.id,
      placementId: placementA.id,
      date: DAY2,
      markedById: admin.id,
      status: "LEAVE",
    });
    await createDay(prisma, orgId, {
      employeeId: employeeB.id,
      placementId: placementB.id,
      date: DAY1,
      markedById: admin.id,
      status: "HALF_DAY",
      isNightShift: true,
    });

    const result = await postExport(
      token,
      { month: MONTH, projectId: project.id },
      randomUUID(),
    );
    assert.equal(result.response.status, 200, JSON.stringify(result.body));
    assertValid(
      validators.success.exportAttendance,
      result.body,
      "exportAttendance",
    );
    const fileRef = result.body.data as FileRef;
    assert.equal(fileRef.status, "READY");

    const row = await prisma.file_object.findUniqueOrThrow({
      where: { id: fileRef.fileId },
    });
    assert.equal(row.org_id, orgId);
    assert.equal(row.content_type, "text/csv; charset=utf-8");
    assert.equal(row.status, "READY");
    assert.ok(row.sha256, "checksum stored");

    const stored = await getFileStorage().getObject(row.storage_key);
    assert.ok(stored, "csv object exists in private storage");
    const csv = stored!.body.toString("utf8");

    // No thousands separators and no bank/identity columns.
    assert.ok(!/\d{1,3},\d{3}/.test(csv), "no thousands separators");
    assert.ok(!/bank|ifsc|pan|aadhaar/i.test(csv), "no bank or ID columns");

    const records = parseCsv(csv);
    assert.deepEqual(records[0], [...CSV_COLUMNS]);
    assert.equal(records.length, 3, "header plus two employees");

    const byId = new Map(
      records.slice(1).map((record) => [record[0]!, record]),
    );
    const rowA = byId.get(employeeA.id);
    assert.ok(rowA, "employee A row present");
    assert.equal(rowA![1], 'Doe, Jane "JD"');
    assert.equal(rowA![2], "1"); // present
    assert.equal(rowA![5], "1"); // leave
    assert.ok(Number(rowA![9]) >= 0); // unmarked is a number

    const rowB = byId.get(employeeB.id);
    assert.ok(rowB, "employee B row present");
    assert.equal(rowB![1], "Line\nBreak");
    assert.equal(rowB![3], "1"); // halfDay
    assert.equal(rowB![4], "0"); // wfh

    // Round trip: the parsed records reproduce the original names exactly.
    assert.equal(
      records.find((record) => record[0] === employeeA.id)?.[1],
      employeeA.fullName,
    );
    assert.equal(
      records.find((record) => record[0] === employeeB.id)?.[1],
      employeeB.fullName,
    );
  });
});

test("T25-04 EMPLOYEE and VIEWER cannot correct or read history", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId);
    const admin = tokens.ADMIN;
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const placement = await createPlacement(prisma, orgId, {
      employeeId: employee.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: admin.id,
    });
    const day = await createDay(prisma, orgId, {
      employeeId: employee.id,
      placementId: placement.id,
      date: DAY1,
      markedById: admin.id,
    });

    for (const forbidden of [tokens.EMPLOYEE, tokens.VIEWER]) {
      const patched = await patchDay(forbidden.token, day.id, correctBody());
      assert.equal(
        patched.response.status,
        403,
        `${forbidden.role} correctDay: ${JSON.stringify(patched.body)}`,
      );
      assertValid(validators.error, patched.body, `${forbidden.role} correctDay`);

      const history = await fetchHistory(forbidden.token, day.id);
      assert.equal(
        history.response.status,
        403,
        `${forbidden.role} history: ${JSON.stringify(history.body)}`,
      );
      assertValid(
        validators.error,
        history.body,
        `${forbidden.role} getDayHistory`,
      );

      const report = await fetchReport(forbidden.token, `month=${MONTH}`);
      if (forbidden.role === "VIEWER") {
        assert.equal(report.response.status, 200, JSON.stringify(report.body));
      } else {
        assert.equal(report.response.status, 403, JSON.stringify(report.body));
      }
    }

    const anonymous = await patchDay(undefined, day.id, correctBody());
    assert.equal(anonymous.response.status, 401, JSON.stringify(anonymous.body));
    assertValid(validators.error, anonymous.body, "unauthenticated correctDay");

    const stored = await prisma.attendance_day.findUniqueOrThrow({
      where: { id: day.id },
    });
    assert.equal(stored.version, 1);
  });
});

test("T25-05 stale version returns VERSION_CONFLICT with current value", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId);
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const placement = await createPlacement(prisma, orgId, {
      employeeId: employee.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: admin.id,
    });
    const day = await createDay(prisma, orgId, {
      employeeId: employee.id,
      placementId: placement.id,
      date: DAY1,
      markedById: admin.id,
      status: "PRESENT",
    });

    const first = await patchDay(
      token,
      day.id,
      correctBody({ status: "ABSENT", version: 1 }),
    );
    assert.equal(first.response.status, 200, JSON.stringify(first.body));

    const stale = await patchDay(
      token,
      day.id,
      correctBody({ status: "LEAVE", version: 1 }),
    );
    assert.equal(stale.response.status, 412, JSON.stringify(stale.body));
    assertValid(validators.error, stale.body, "stale correctDay");
    assert.equal(stale.body.error?.code, "VERSION_CONFLICT");
    const current = stale.body.error?.details?.current as
      | AttendanceDayDto
      | undefined;
    assert.ok(current, "conflict carries the current value");
    assert.equal(current!.version, 2);
    assert.equal(current!.status, "ABSENT");

    const stored = await prisma.attendance_day.findUniqueOrThrow({
      where: { id: day.id },
    });
    assert.equal(stored.status, "ABSENT");
    assert.equal(stored.version, 2);
    const changes = await prisma.attendance_change.count({
      where: { attendance_day_id: day.id },
    });
    assert.equal(changes, 1, "a refused correction appends no change");
  });
});

test("T25-06 post-lock Admin needs a step-up grant, used once", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId);
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const placement = await createPlacement(prisma, orgId, {
      employeeId: employee.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: admin.id,
    });
    const day = await createDay(prisma, orgId, {
      employeeId: employee.id,
      placementId: placement.id,
      date: DAY1,
      markedById: admin.id,
      status: "PRESENT",
    });
    await createLockedRun(prisma, orgId, admin.id);

    // Admin without a grant is refused while the period is locked.
    const refused = await patchDay(token, day.id, correctBody());
    assert.equal(refused.response.status, 422, JSON.stringify(refused.body));
    assert.equal(refused.body.error?.details?.code, "PERIOD_LOCKED");

    await enrollPin(token);
    const { grant } = await issuePinGrant(token, "correctDay", day.id);

    const key = randomUUID();
    const allowed = await patchDay(token, day.id, correctBody(), {
      idempotencyKey: key,
      stepUpGrant: grant,
    });
    assert.equal(allowed.response.status, 200, JSON.stringify(allowed.body));
    assertValid(validators.success.correctDay, allowed.body, "correctDay");
    const data = allowed.body.data as CorrectResult;
    assert.equal(data.day.status, "ABSENT");
    assert.equal(data.day.version, 2);
    assert.equal(data.payEffect, "NEXT_RUN");
    assert.equal(data.billEffect, "NONE", "internal project is not invoiced");

    const changes = await prisma.attendance_change.findMany({
      where: { attendance_day_id: day.id },
    });
    assert.equal(changes.length, 1);
    assert.equal(
      (changes[0]!.old_values as { status: string }).status,
      "PRESENT",
    );
    assert.equal(
      (changes[0]!.new_values as { status: string }).status,
      "ABSENT",
    );

    // Idempotent replay returns the stored response and writes nothing new.
    const replay = await patchDay(token, day.id, correctBody(), {
      idempotencyKey: key,
      stepUpGrant: grant,
    });
    assert.equal(replay.response.status, 200, JSON.stringify(replay.body));
    assert.deepEqual(replay.body, allowed.body, "identical idempotent replay");

    // The grant itself is single use: a fresh key cannot reuse it.
    const reused = await patchDay(
      token,
      day.id,
      correctBody({ status: "LEAVE", version: 2 }),
      { stepUpGrant: grant },
    );
    assert.equal(reused.response.status, 412, JSON.stringify(reused.body));
    assert.equal(reused.body.error?.code, "STEP_UP_INVALID");
    assertValid(validators.error, reused.body, "reused grant");

    const afterGrant = await prisma.attendance_day.findUniqueOrThrow({
      where: { id: day.id },
    });
    assert.equal(afterGrant.version, 2, "refused replay did not change the day");
    const changeCount = await prisma.attendance_change.count({
      where: { attendance_day_id: day.id },
    });
    assert.equal(changeCount, 1);
  });
});

test("T25-07 supervisor cannot correct a day they do not supervise", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId);
    const supervisorA = await createUser(prisma, orgId, "SUPERVISOR", "Super A");
    const supervisorB = await createUser(prisma, orgId, "SUPERVISOR", "Super B");
    const tokenA = await loginUser(supervisorA, `device-a-${randomUUID()}`);
    const tokenB = await loginUser(supervisorB, `device-b-${randomUUID()}`);
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const placement = await createPlacement(prisma, orgId, {
      employeeId: employee.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: supervisorA.id,
    });
    const day = await createDay(prisma, orgId, {
      employeeId: employee.id,
      placementId: placement.id,
      date: DAY1,
      markedById: supervisorA.id,
      status: "PRESENT",
    });

    const outOfScope = await patchDay(tokenB, day.id, correctBody());
    assert.equal(outOfScope.response.status, 403, JSON.stringify(outOfScope.body));
    assertValid(validators.error, outOfScope.body, "out-of-scope correctDay");

    const historyB = await fetchHistory(tokenB, day.id);
    assert.equal(historyB.response.status, 403, JSON.stringify(historyB.body));

    const crossOrg = await patchDay(
      tokenA,
      randomUUID(),
      correctBody(),
    );
    assert.equal(crossOrg.response.status, 404, JSON.stringify(crossOrg.body));

    const inScope = await patchDay(tokenA, day.id, correctBody());
    assert.equal(inScope.response.status, 200, JSON.stringify(inScope.body));
    assertValid(validators.success.correctDay, inScope.body, "in-scope");

    const historyA = await fetchHistory(tokenA, day.id);
    assert.equal(historyA.response.status, 200, JSON.stringify(historyA.body));
    assertValid(
      validators.success.getDayHistory,
      historyA.body,
      "in-scope getDayHistory",
    );
    assert.equal((historyA.body.data as ChangeDto[]).length, 1);
  });
});

test("T25-08 report totals include Holiday and unmarked days", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId);
    const tokens = await createTokens(prisma, orgId);
    const supervisorA = tokens.SUPERVISOR;
    const supervisorB = await createUser(
      prisma,
      orgId,
      "SUPERVISOR",
      "Super Other",
    );
    const tokenB = await loginUser(supervisorB);
    const employeeA = await createUser(prisma, orgId, "EMPLOYEE", "Report A");
    const employeeB = await createUser(prisma, orgId, "EMPLOYEE", "Report B");
    const placementA = await createPlacement(prisma, orgId, {
      employeeId: employeeA.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: supervisorA.id,
      weeklyOffDays: [7],
    });
    const placementB = await createPlacement(prisma, orgId, {
      employeeId: employeeB.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: supervisorB.id,
      weeklyOffDays: [7],
    });
    await prisma.holiday.create({
      data: {
        org_id: orgId,
        project_id: project.id,
        holiday_date: dateOnly(HOLIDAY_DATE),
        name: "Company Day",
      },
    });

    await createDay(prisma, orgId, {
      employeeId: employeeA.id,
      placementId: placementA.id,
      date: DAY1,
      markedById: supervisorA.id,
      status: "PRESENT",
    });
    await createDay(prisma, orgId, {
      employeeId: employeeA.id,
      placementId: placementA.id,
      date: DAY2,
      markedById: supervisorA.id,
      status: "ABSENT",
    });
    await createDay(prisma, orgId, {
      employeeId: employeeA.id,
      placementId: placementA.id,
      date: DAY3,
      markedById: supervisorA.id,
      status: "HOLIDAY",
    });
    await createDay(prisma, orgId, {
      employeeId: employeeA.id,
      placementId: placementA.id,
      date: SUNDAY,
      markedById: supervisorA.id,
      status: "WEEKLY_OFF",
    });
    await createDay(prisma, orgId, {
      employeeId: employeeB.id,
      placementId: placementB.id,
      date: DAY1,
      markedById: supervisorB.id,
      status: "PRESENT",
    });

    const query = `month=${MONTH}&projectId=${encodeURIComponent(project.id)}`;

    const adminResult = await fetchReport(tokens.ADMIN.token, query);
    assert.equal(adminResult.response.status, 200, JSON.stringify(adminResult.body));
    assertValid(
      validators.success.getAttendanceReport,
      adminResult.body,
      "getAttendanceReport",
    );
    const rows = adminResult.body.data as ReportRow[];
    assert.equal(rows.length, 2);
    const rowA = rows.find((row) => row.employeeId === employeeA.id)!;
    const rowB = rows.find((row) => row.employeeId === employeeB.id)!;
    assert.equal(rowA.name, "Report A");
    assert.equal(rowA.present, 1);
    assert.equal(rowA.absent, 1);
    assert.equal(rowA.holiday, 1);
    assert.equal(rowA.weeklyOff, 1);
    assert.equal(rowA.unmarked, 20, "23 expected days minus 3 marked");
    assert.equal(rowB.present, 1);
    assert.equal(rowB.unmarked, 22, "23 expected days minus 1 marked");

    const viewerResult = await fetchReport(tokens.VIEWER.token, query);
    assert.equal(viewerResult.response.status, 200, JSON.stringify(viewerResult.body));
    assert.equal((viewerResult.body.data as ReportRow[]).length, 2);

    const supervisorResult = await fetchReport(supervisorA.token, query);
    assert.equal(
      supervisorResult.response.status,
      200,
      JSON.stringify(supervisorResult.body),
    );
    const supervised = supervisorResult.body.data as ReportRow[];
    assert.equal(supervised.length, 1, "N-10: only supervised people");
    assert.equal(supervised[0]!.employeeId, employeeA.id);

    const otherSupervisor = await fetchReport(tokenB, query);
    assert.equal(otherSupervisor.response.status, 200);
    const otherRows = otherSupervisor.body.data as ReportRow[];
    assert.equal(otherRows.length, 1);
    assert.equal(otherRows[0]!.employeeId, employeeB.id);

    const employeeResult = await fetchReport(tokens.EMPLOYEE.token, query);
    assert.equal(employeeResult.response.status, 403);

    const badMonth = await fetchReport(tokens.ADMIN.token, "month=2026-13");
    assert.equal(badMonth.response.status, 400, JSON.stringify(badMonth.body));
    assert.equal(badMonth.body.error?.code, "VALIDATION_FAILED");

    const missingMonth = await fetchReport(tokens.ADMIN.token, "projectId=x");
    assert.equal(missingMonth.response.status, 400);
  });
});

test("T25-09 export replays with one file and one audit row", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId);
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const placement = await createPlacement(prisma, orgId, {
      employeeId: employee.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: admin.id,
    });
    await createDay(prisma, orgId, {
      employeeId: employee.id,
      placementId: placement.id,
      date: DAY1,
      markedById: admin.id,
      status: "PRESENT",
    });

    const key = randomUUID();
    const first = await postExport(token, { month: MONTH }, key);
    assert.equal(first.response.status, 200, JSON.stringify(first.body));
    assertValid(
      validators.success.exportAttendance,
      first.body,
      "exportAttendance first",
    );

    const second = await postExport(token, { month: MONTH }, key);
    assert.equal(second.response.status, 200, JSON.stringify(second.body));
    assert.deepEqual(second.body.data, first.body.data, "identical replay");

    const auditsAfterReplay = await prisma.security_audit_log.count({
      where: { org_id: orgId, action: "report.export", result: "ALLOW" },
    });
    assert.equal(auditsAfterReplay, 1, "replay does not duplicate the export audit");

    const conflict = await postExport(
      token,
      { month: MONTH, projectId: project.id },
      randomUUID(),
    );
    assert.equal(conflict.response.status, 200, "different key exports again");

    const files = await prisma.file_object.findMany({
      where: { org_id: orgId },
    });
    assert.equal(files.length, 2, "one file per distinct key");

    const audits = await prisma.security_audit_log.count({
      where: { org_id: orgId, action: "report.export", result: "ALLOW" },
    });
    assert.equal(audits, 2, "one audit per distinct export");

    const stored = await prisma.file_object.findUniqueOrThrow({
      where: { id: (first.body.data as FileRef).fileId },
    });
    const object = await getFileStorage().getObject(stored.storage_key);
    assert.ok(object, "first export object still readable");
  });
});

test("T25-10 responses match openapi.yaml and bad input is rejected", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId);
    const admin = tokens.ADMIN;
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const placement = await createPlacement(prisma, orgId, {
      employeeId: employee.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: admin.id,
    });
    const day = await createDay(prisma, orgId, {
      employeeId: employee.id,
      placementId: placement.id,
      date: DAY1,
      markedById: admin.id,
      status: "PRESENT",
    });

    const patched = await patchDay(admin.token, day.id, correctBody());
    assert.equal(patched.response.status, 200, JSON.stringify(patched.body));
    assertValid(validators.success.correctDay, patched.body, "correctDay");

    const history = await fetchHistory(admin.token, day.id);
    assert.equal(history.response.status, 200, JSON.stringify(history.body));
    assertValid(
      validators.success.getDayHistory,
      history.body,
      "getDayHistory",
    );

    const report = await fetchReport(
      admin.token,
      `month=${MONTH}&projectId=${encodeURIComponent(project.id)}`,
    );
    assert.equal(report.response.status, 200, JSON.stringify(report.body));
    assertValid(
      validators.success.getAttendanceReport,
      report.body,
      "getAttendanceReport",
    );

    const exported = await postExport(admin.token, { month: MONTH });
    assert.equal(exported.response.status, 200, JSON.stringify(exported.body));
    assertValid(
      validators.success.exportAttendance,
      exported.body,
      "exportAttendance",
    );

    // Invalid input on every operation.
    const badStatus = await patchDay(
      admin.token,
      day.id,
      correctBody({ status: "SICK" }),
    );
    assert.equal(badStatus.response.status, 400, JSON.stringify(badStatus.body));
    assertValid(validators.error, badStatus.body, "invalid status");

    const badReason = await patchDay(
      admin.token,
      day.id,
      correctBody({ reason: "" }),
    );
    assert.equal(badReason.response.status, 400);

    const badId = await patchDay(admin.token, "not-a-uuid", correctBody());
    assert.equal(badId.response.status, 400, JSON.stringify(badId.body));

    const badHistoryId = await fetchHistory(admin.token, "not-a-uuid");
    assert.equal(badHistoryId.response.status, 400);

    const badExport = await postExport(admin.token, { month: "2026/02" });
    assert.equal(badExport.response.status, 400, JSON.stringify(badExport.body));
    assertValid(validators.error, badExport.body, "invalid export month");

    const stored = await prisma.attendance_day.findUniqueOrThrow({
      where: { id: day.id },
    });
    assert.equal(stored.status, "ABSENT", "invalid input changed nothing");
    assert.equal(stored.version, 2, "only the valid correction incremented version");
  });
});

test("T25-11 corrections and exports are audited", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId);
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const placement = await createPlacement(prisma, orgId, {
      employeeId: employee.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: admin.id,
    });
    const day = await createDay(prisma, orgId, {
      employeeId: employee.id,
      placementId: placement.id,
      date: DAY1,
      markedById: admin.id,
      status: "PRESENT",
    });

    const patched = await patchDay(token, day.id, correctBody());
    assert.equal(patched.response.status, 200, JSON.stringify(patched.body));

    const exported = await postExport(token, { month: MONTH });
    assert.equal(exported.response.status, 200, JSON.stringify(exported.body));

    const correctionAudit = await prisma.security_audit_log.findMany({
      where: { org_id: orgId, action: "attendance.correct" },
    });
    assert.equal(correctionAudit.length, 1);
    assert.equal(correctionAudit[0]!.result, "ALLOW");
    assert.equal(correctionAudit[0]!.entity_id, day.id);

    const exportAudit = await prisma.security_audit_log.findMany({
      where: { org_id: orgId, action: "report.export" },
    });
    assert.equal(exportAudit.length, 1);
    assert.equal(exportAudit[0]!.entity_type, "file_object");
    assert.equal(
      exportAudit[0]!.entity_id,
      (exported.body.data as FileRef).fileId,
    );

    const changes = await prisma.attendance_change.count({
      where: { attendance_day_id: day.id },
    });
    assert.equal(changes, 1);

    // A refused correction leaves no audit of success and no change row.
    const refused = await patchDay(token, day.id, correctBody({ version: 99 }));
    assert.equal(refused.response.status, 412);
    const after = await prisma.security_audit_log.count({
      where: { org_id: orgId, action: "attendance.correct", result: "ALLOW" },
    });
    assert.equal(after, 1);
  });
});
