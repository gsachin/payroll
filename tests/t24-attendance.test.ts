import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test, { after } from "node:test";

import bcrypt from "bcryptjs";

import { GET as getRoster } from "../src/app/api/mobile/v1/attendance/roster/route";
import { POST as markAttendance } from "../src/app/api/mobile/v1/attendance/batches/route";
import { GET as getMyAttendance } from "../src/app/api/mobile/v1/me/attendance/route";
import { POST as login } from "../src/app/api/mobile/v1/auth/login/route";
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

process.env.AUTH_SECRET ??= "t24-test-secret-0123456789abcdef";

const ROLES = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "EMPLOYEE",
  "VIEWER",
] as const;
type TestRole = (typeof ROLES)[number];

const DAY1 = "2026-02-02"; // Monday (ISO weekday 1)
const DAY2 = "2026-02-03"; // Tuesday
const DAY3 = "2026-02-04"; // Wednesday
const DAY4 = "2026-02-05"; // Thursday

after(async () => {
  await disconnectTargetPrisma();
});

function requireAdminUrl(): string {
  if (!adminUrl) {
    throw new Error(
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T24 tests",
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
  const name = `erp_t24_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
      data: { id: orgId, name: `T24 Organization ${orgId}` },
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
  const email = `t24-${id}@example.test`;
  const password = "Password123!";
  const name = fullName ?? `T24 ${role}`;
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
      getRoster: success("/attendance/roster", "get"),
      markAttendance: success("/attendance/batches", "post"),
      getMyAttendance: success("/me/attendance", "get"),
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
  } = {},
): Request {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-forwarded-for": "203.0.113.82",
  };
  if (options.token) {
    headers.authorization = `Bearer ${options.token}`;
  }
  if (options.idempotencyKey) {
    headers["idempotency-key"] = options.idempotencyKey;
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
    error?: {
      code?: string;
      message?: string;
      fields?: Array<{ path: string; code: string; message: string }>;
      details?: Record<string, unknown>;
    };
  };
};

async function invoke(handler: Handler, request: Request): Promise<ApiResult> {
  const response = await handler(request);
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

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

async function createProject(
  prisma: TestPrisma,
  orgId: string,
  name = "T24 Site",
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
  rates: {
    billRatePaise?: bigint;
    costRatePaise?: bigint;
    nightAllowancePaise?: bigint;
    otherAllowancePaise?: bigint;
  } = {},
): Promise<{ id: string }> {
  return prisma.job_role.create({
    data: {
      org_id: orgId,
      code: `T24_${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`,
      name: "Security Guard",
      bill_rate_paise: rates.billRatePaise ?? BigInt(120000),
      cost_rate_paise: rates.costRatePaise ?? BigInt(80000),
      night_allowance_paise: rates.nightAllowancePaise ?? BigInt(10000),
      other_allowance_paise: rates.otherAllowancePaise ?? BigInt(5000),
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
    costRatePaise?: bigint;
    billRatePaise?: bigint;
    nightAllowancePaise?: bigint;
    otherAllowancePaise?: bigint;
    defaultNightShift?: boolean;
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
      cost_rate_paise: input.costRatePaise ?? null,
      bill_rate_paise: input.billRatePaise ?? null,
      night_allowance_paise: input.nightAllowancePaise ?? null,
      other_allowance_paise: input.otherAllowancePaise ?? null,
      default_night_shift: input.defaultNightShift ?? false,
      weekly_off_days: input.weeklyOffDays ?? [],
    },
  });
}

type RosterRow = {
  placementId: string;
  employeeId: string;
  name: string;
  dayId?: string;
  status?: string;
  isNightShift: boolean;
  version: number;
  expected: boolean;
};

type Roster = {
  projectId: string;
  date: string;
  locked: boolean;
  rows: RosterRow[];
};

type Accepted = {
  placementId: string;
  dayId: string;
  version: number;
};

type Rejected = {
  placementId: string;
  code: string;
  message: string;
  current?: RosterRow;
};

type BatchResult = {
  accepted: Accepted[];
  rejected: Rejected[];
};

type MyAttendanceDay = {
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

function rosterPath(projectId: string, date: string): string {
  return `/attendance/roster?projectId=${encodeURIComponent(projectId)}&date=${encodeURIComponent(date)}`;
}

async function fetchRoster(
  token: string | undefined,
  projectId: string,
  date: string,
): Promise<ApiResult> {
  return invoke(
    getRoster as Handler,
    makeRequest("GET", rosterPath(projectId, date), { token }),
  );
}

function batchBody(input: {
  projectId: string;
  date?: string;
  source?: string;
  rows: Array<Record<string, unknown>>;
}) {
  return {
    projectId: input.projectId,
    date: input.date ?? DAY1,
    source: input.source ?? "WEB",
    rows: input.rows,
  };
}

function markRow(
  placementId: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    placementId,
    status: "PRESENT",
    isNightShift: false,
    baseVersion: 0,
    ...overrides,
  };
}

async function postBatch(
  token: string | undefined,
  body: unknown,
  idempotencyKey?: string,
): Promise<ApiResult> {
  return invoke(
    markAttendance as Handler,
    makeRequest("POST", "/attendance/batches", {
      token,
      body,
      idempotencyKey,
    }),
  );
}

async function postMark(
  token: string,
  body: unknown,
  idempotencyKey = randomUUID(),
): Promise<BatchResult> {
  const result = await postBatch(token, body, idempotencyKey);
  assert.equal(result.response.status, 200, JSON.stringify(result.body));
  assertValid(validators.success.markAttendance, result.body, "markAttendance");
  return result.body.data as BatchResult;
}

async function fetchMyAttendance(
  token: string | undefined,
  query: string,
): Promise<ApiResult> {
  return invoke(
    getMyAttendance as Handler,
    makeRequest("GET", `/me/attendance?${query}`, { token }),
  );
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

test("T24-01 one bad row does not abort the others", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId);
    const admin = await createUser(prisma, orgId, "ADMIN");
    const adminToken = await loginUser(admin);
    const employee1 = await createUser(prisma, orgId, "EMPLOYEE", "Good Row");
    const employee2 = await createUser(prisma, orgId, "EMPLOYEE", "Bad Row");
    const placement1 = await createPlacement(prisma, orgId, {
      employeeId: employee1.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: admin.id,
    });
    const placement2 = await createPlacement(prisma, orgId, {
      employeeId: employee2.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: admin.id,
      startDate: "2026-02-10",
    });

    const result = await postBatch(
      adminToken,
      batchBody({
        projectId: project.id,
        rows: [markRow(placement1.id), markRow(placement2.id)],
      }),
      randomUUID(),
    );
    assert.equal(result.response.status, 200, JSON.stringify(result.body));
    assertValid(validators.success.markAttendance, result.body, "T24-01");
    const data = result.body.data as BatchResult;
    assert.equal(data.accepted.length, 1);
    assert.equal(data.accepted[0]!.placementId, placement1.id);
    assert.equal(data.rejected.length, 1);
    assert.equal(data.rejected[0]!.placementId, placement2.id);
    assert.equal(data.rejected[0]!.code, "BUSINESS_RULE");

    const stored = await prisma.attendance_day.findMany({
      where: { org_id: orgId },
    });
    assert.equal(stored.length, 1);
    assert.equal(stored[0]!.placement_id, placement1.id);
    assert.equal(stored[0]!.status, "PRESENT");
  });
});

test("T24-02 two supervisors: second gets VERSION_CONFLICT with current value", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId);
    const supervisor = await createUser(prisma, orgId, "SUPERVISOR");
    const deviceA = await loginUser(supervisor, `device-a-${randomUUID()}`);
    const deviceB = await loginUser(supervisor, `device-b-${randomUUID()}`);
    const employee = await createUser(prisma, orgId, "EMPLOYEE", "Conflict Day");
    const placement = await createPlacement(prisma, orgId, {
      employeeId: employee.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: supervisor.id,
    });

    const first = await postMark(
      deviceA,
      batchBody({
        projectId: project.id,
        rows: [markRow(placement.id, { status: "PRESENT" })],
      }),
    );
    assert.equal(first.accepted.length, 1);
    const accepted = first.accepted[0]!;
    assert.equal(accepted.version, 1);

    const second = await postMark(
      deviceB,
      batchBody({
        projectId: project.id,
        rows: [
          markRow(placement.id, {
            status: "ABSENT",
            isNightShift: true,
            baseVersion: 0,
          }),
        ],
      }),
    );
    assert.equal(second.accepted.length, 0);
    assert.equal(second.rejected.length, 1);
    const rejected = second.rejected[0]!;
    assert.equal(rejected.placementId, placement.id);
    assert.equal(rejected.code, "VERSION_CONFLICT");
    assert.deepEqual(rejected.current, {
      placementId: placement.id,
      employeeId: employee.id,
      name: "Conflict Day",
      dayId: accepted.dayId,
      status: "PRESENT",
      isNightShift: false,
      version: 1,
      expected: true,
    });

    const stored = await prisma.attendance_day.findMany({
      where: { org_id: orgId },
    });
    assert.equal(stored.length, 1);
    assert.equal(stored[0]!.status, "PRESENT");
    assert.equal(stored[0]!.version, 1);
  });
});

test("T24-03 supervisor cannot mark a site they do not supervise", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const project1 = await createProject(prisma, orgId, "Supervised Site");
    const project2 = await createProject(prisma, orgId, "Other Site");
    const role = await createRole(prisma, orgId);
    const supervisorA = await createUser(prisma, orgId, "SUPERVISOR");
    const supervisorB = await createUser(prisma, orgId, "SUPERVISOR");
    const supervisorC = await createUser(prisma, orgId, "SUPERVISOR");
    const tokenA = await loginUser(supervisorA);
    const tokenB = await loginUser(supervisorB);
    const tokenC = await loginUser(supervisorC);
    const employee1 = await createUser(prisma, orgId, "EMPLOYEE", "A Person");
    const employee2 = await createUser(prisma, orgId, "EMPLOYEE", "B Person");
    const employee3 = await createUser(prisma, orgId, "EMPLOYEE", "C Person");
    const placement1 = await createPlacement(prisma, orgId, {
      employeeId: employee1.id,
      projectId: project1.id,
      jobRoleId: role.id,
      supervisorId: supervisorA.id,
    });
    await createPlacement(prisma, orgId, {
      employeeId: employee2.id,
      projectId: project2.id,
      jobRoleId: role.id,
      supervisorId: supervisorB.id,
    });
    const placement3 = await createPlacement(prisma, orgId, {
      employeeId: employee3.id,
      projectId: project1.id,
      jobRoleId: role.id,
      supervisorId: supervisorC.id,
    });

    const rosterB = await fetchRoster(tokenB, project1.id, DAY1);
    assert.equal(rosterB.response.status, 403, JSON.stringify(rosterB.body));
    assertValid(validators.error, rosterB.body, "T24-03 roster forbidden");
    assert.equal(rosterB.body.error?.code, "FORBIDDEN");

    const batchB = await postBatch(
      tokenB,
      batchBody({
        projectId: project1.id,
        rows: [markRow(placement1.id)],
      }),
      randomUUID(),
    );
    assert.equal(batchB.response.status, 403, JSON.stringify(batchB.body));
    assertValid(validators.error, batchB.body, "T24-03 batch forbidden");
    assert.equal(batchB.body.error?.code, "FORBIDDEN");

    const before = await prisma.attendance_day.count({
      where: { org_id: orgId },
    });
    assert.equal(before, 0);

    const mixed = await postMark(
      tokenC,
      batchBody({
        projectId: project1.id,
        rows: [markRow(placement1.id), markRow(placement3.id)],
      }),
    );
    assert.equal(mixed.accepted.length, 1);
    assert.equal(mixed.accepted[0]!.placementId, placement3.id);
    assert.equal(mixed.rejected.length, 1);
    assert.equal(mixed.rejected[0]!.placementId, placement1.id);
    assert.equal(mixed.rejected[0]!.code, "FORBIDDEN");

    const placement1Rows = await prisma.attendance_day.findMany({
      where: { org_id: orgId, placement_id: placement1.id },
    });
    assert.equal(placement1Rows.length, 0);

    const allowed = await postMark(
      tokenA,
      batchBody({
        projectId: project1.id,
        rows: [markRow(placement1.id)],
      }),
    );
    assert.equal(allowed.accepted.length, 1);
    assert.equal(allowed.rejected.length, 0);
    const stored = await prisma.attendance_day.findMany({
      where: { org_id: orgId },
    });
    assert.equal(stored.length, 2);
  });
});

test("T24-04 locked period returns PERIOD_LOCKED", async () => {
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
    await prisma.pay_run.create({
      data: {
        org_id: orgId,
        period_start: dateOnly("2026-02-01"),
        period_end: dateOnly("2026-02-28"),
        status: "LOCKED",
        policy_snapshot: {},
        locked_at: new Date(),
        locked_by: supervisor.id,
      },
    });

    const rosterResult = await fetchRoster(token, project.id, DAY1);
    assert.equal(rosterResult.response.status, 200);
    assertValid(validators.success.getRoster, rosterResult.body, "T24-04 roster");
    const roster = rosterResult.body.data as Roster;
    assert.equal(roster.locked, true);
    assert.equal(roster.rows.length, 1);
    assert.equal(roster.rows[0]!.placementId, placement.id);

    const batch = await postBatch(
      token,
      batchBody({
        projectId: project.id,
        rows: [markRow(placement.id)],
      }),
      randomUUID(),
    );
    assert.equal(batch.response.status, 200, JSON.stringify(batch.body));
    assertValid(validators.success.markAttendance, batch.body, "T24-04 batch");
    const data = batch.body.data as BatchResult;
    assert.equal(data.accepted.length, 0);
    assert.equal(data.rejected.length, 1);
    assert.equal(data.rejected[0]!.placementId, placement.id);
    assert.equal(data.rejected[0]!.code, "PERIOD_LOCKED");
    const stored = await prisma.attendance_day.count({
      where: { org_id: orgId },
    });
    assert.equal(stored, 0);
  });
});

test("T24-05 resave keeps rates", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId);
    const admin = await createUser(prisma, orgId, "ADMIN");
    const adminToken = await loginUser(admin);
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const placement = await createPlacement(prisma, orgId, {
      employeeId: employee.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: admin.id,
      costRatePaise: BigInt(70000),
      billRatePaise: BigInt(110000),
      nightAllowancePaise: BigInt(12000),
      otherAllowancePaise: BigInt(2000),
    });

    const first = await postMark(
      adminToken,
      batchBody({
        projectId: project.id,
        rows: [
          markRow(placement.id, {
            status: "PRESENT",
            isNightShift: true,
            baseVersion: 0,
          }),
        ],
      }),
    );
    assert.equal(first.accepted.length, 1);
    const dayId = first.accepted[0]!.dayId;
    let stored = await prisma.attendance_day.findUniqueOrThrow({
      where: { id: dayId },
    });
    assert.equal(stored.cost_rate_paise, BigInt(70000));
    assert.equal(stored.bill_rate_paise, BigInt(110000));
    assert.equal(stored.night_allowance_paise, BigInt(12000));
    assert.equal(stored.other_allowance_paise, BigInt(2000));
    assert.equal(stored.version, 1);

    await prisma.placement.update({
      where: { id: placement.id },
      data: {
        cost_rate_paise: BigInt(90000),
        bill_rate_paise: BigInt(130000),
        night_allowance_paise: BigInt(15000),
        other_allowance_paise: BigInt(3000),
        version: { increment: 1 },
      },
    });
    await prisma.job_role.update({
      where: { id: role.id },
      data: {
        cost_rate_paise: BigInt(95000),
        bill_rate_paise: BigInt(140000),
        night_allowance_paise: BigInt(16000),
        other_allowance_paise: BigInt(4000),
      },
    });

    const second = await postMark(
      adminToken,
      batchBody({
        projectId: project.id,
        rows: [
          markRow(placement.id, {
            status: "HALF_DAY",
            isNightShift: true,
            baseVersion: 1,
          }),
        ],
      }),
    );
    assert.equal(second.accepted.length, 1);
    assert.equal(second.accepted[0]!.version, 2);
    stored = await prisma.attendance_day.findUniqueOrThrow({
      where: { id: dayId },
    });
    assert.equal(stored.status, "HALF_DAY");
    assert.equal(stored.version, 2);
    assert.equal(stored.cost_rate_paise, BigInt(70000));
    assert.equal(stored.bill_rate_paise, BigInt(110000));
    assert.equal(stored.night_allowance_paise, BigInt(12000));
    assert.equal(stored.other_allowance_paise, BigInt(2000));

    const third = await postMark(
      adminToken,
      batchBody({
        projectId: project.id,
        rows: [
          markRow(placement.id, {
            status: "ABSENT",
            isNightShift: false,
            baseVersion: 2,
          }),
        ],
      }),
    );
    assert.equal(third.accepted.length, 1);
    assert.equal(third.accepted[0]!.version, 3);
    stored = await prisma.attendance_day.findUniqueOrThrow({
      where: { id: dayId },
    });
    assert.equal(stored.status, "ABSENT");
    assert.equal(stored.is_night_shift, false);
    assert.equal(stored.night_allowance_paise, BigInt(0));
    assert.equal(stored.cost_rate_paise, BigInt(70000));
    assert.equal(stored.bill_rate_paise, BigInt(110000));
    assert.equal(stored.other_allowance_paise, BigInt(2000));
  });
});

test("T24-06 getRoster returns scoped rows with expected, existing day and locked state", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId);
    const admin = await createUser(prisma, orgId, "ADMIN");
    const adminToken = await loginUser(admin);
    const supervisorA = await createUser(prisma, orgId, "SUPERVISOR");
    const supervisorB = await createUser(prisma, orgId, "SUPERVISOR");
    const tokenA = await loginUser(supervisorA);
    const tokenB = await loginUser(supervisorB);
    const employee1 = await createUser(prisma, orgId, "EMPLOYEE", "Monday Off");
    const employee2 = await createUser(prisma, orgId, "EMPLOYEE", "Already Marked");
    const employee3 = await createUser(prisma, orgId, "EMPLOYEE", "Other Supervisor");
    const placement1 = await createPlacement(prisma, orgId, {
      employeeId: employee1.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: supervisorA.id,
      weeklyOffDays: [1],
      defaultNightShift: true,
    });
    const placement2 = await createPlacement(prisma, orgId, {
      employeeId: employee2.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: supervisorA.id,
    });
    const placement3 = await createPlacement(prisma, orgId, {
      employeeId: employee3.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: supervisorB.id,
    });
    const existingDay = await prisma.attendance_day.create({
      data: {
        org_id: orgId,
        employee_id: employee2.id,
        placement_id: placement2.id,
        work_date: dateOnly(DAY1),
        shift_no: 1,
        is_night_shift: false,
        status: "PRESENT",
        cost_rate_paise: BigInt(80000),
        bill_rate_paise: BigInt(120000),
        night_allowance_paise: BigInt(0),
        other_allowance_paise: BigInt(5000),
        marked_by_id: admin.id,
        mark_source: "WEB",
        version: 1,
      },
    });
    await prisma.holiday.create({
      data: {
        org_id: orgId,
        project_id: project.id,
        holiday_date: dateOnly(DAY2),
        name: "Project Holiday",
        paid: true,
        billable: false,
      },
    });
    await prisma.holiday.create({
      data: {
        org_id: orgId,
        project_id: null,
        holiday_date: dateOnly(DAY4),
        name: "Org Holiday",
        paid: false,
        billable: false,
      },
    });

    const allResult = await fetchRoster(adminToken, project.id, DAY1);
    assert.equal(allResult.response.status, 200, JSON.stringify(allResult.body));
    assertValid(validators.success.getRoster, allResult.body, "T24-06 admin");
    const all = allResult.body.data as Roster;
    assert.equal(all.projectId, project.id);
    assert.equal(all.date, DAY1);
    assert.equal(all.locked, false);
    assert.equal(all.rows.length, 3);
    const row1 = all.rows.find((row) => row.placementId === placement1.id)!;
    const row2 = all.rows.find((row) => row.placementId === placement2.id)!;
    const row3 = all.rows.find((row) => row.placementId === placement3.id)!;
    assert.deepEqual(row1, {
      placementId: placement1.id,
      employeeId: employee1.id,
      name: "Monday Off",
      isNightShift: true,
      version: 0,
      expected: false,
    });
    assert.deepEqual(row2, {
      placementId: placement2.id,
      employeeId: employee2.id,
      name: "Already Marked",
      dayId: existingDay.id,
      status: "PRESENT",
      isNightShift: false,
      version: 1,
      expected: true,
    });
    assert.equal(row3.expected, true);
    assert.equal(row3.version, 0);

    const supervisorAResult = await fetchRoster(tokenA, project.id, DAY1);
    assert.equal(supervisorAResult.response.status, 200);
    assertValid(validators.success.getRoster, supervisorAResult.body, "T24-06 A");
    const supervisorARoster = supervisorAResult.body.data as Roster;
    assert.deepEqual(
      supervisorARoster.rows.map((row) => row.placementId).sort(),
      [placement1.id, placement2.id].sort(),
    );

    const supervisorBResult = await fetchRoster(tokenB, project.id, DAY1);
    assert.equal(supervisorBResult.response.status, 200);
    assertValid(validators.success.getRoster, supervisorBResult.body, "T24-06 B");
    const supervisorBRoster = supervisorBResult.body.data as Roster;
    assert.deepEqual(
      supervisorBRoster.rows.map((row) => row.placementId),
      [placement3.id],
    );

    const projectHolidayResult = await fetchRoster(adminToken, project.id, DAY2);
    assert.equal(projectHolidayResult.response.status, 200);
    const projectHoliday = projectHolidayResult.body.data as Roster;
    assert.equal(projectHoliday.rows.length, 3);
    assert.equal(projectHoliday.rows.every((row) => !row.expected), true);

    const orgHolidayResult = await fetchRoster(adminToken, project.id, DAY4);
    assert.equal(orgHolidayResult.response.status, 200);
    const orgHoliday = orgHolidayResult.body.data as Roster;
    assert.equal(orgHoliday.rows.every((row) => !row.expected), true);

    await prisma.pay_run.create({
      data: {
        org_id: orgId,
        period_start: dateOnly("2026-04-01"),
        period_end: dateOnly("2026-04-30"),
        status: "DRAFT",
        policy_snapshot: {},
      },
    });
    const draftResult = await fetchRoster(adminToken, project.id, "2026-04-02");
    assert.equal(draftResult.response.status, 200);
    assert.equal((draftResult.body.data as Roster).locked, false);
  });
});

test("T24-07 getRoster covers every role, unauthenticated and invalid input", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId);
    const users = await createTokens(prisma, orgId);
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    await createPlacement(prisma, orgId, {
      employeeId: employee.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: users.SUPERVISOR.id,
    });

    for (const allowed of ["SUPER_ADMIN", "ADMIN", "SUPERVISOR"] as const) {
      const result = await fetchRoster(users[allowed].token, project.id, DAY1);
      assert.equal(result.response.status, 200, `${allowed}: ${JSON.stringify(result.body)}`);
      assertValid(validators.success.getRoster, result.body, `T24-07 ${allowed}`);
    }

    for (const forbidden of ["EMPLOYEE", "VIEWER"] as const) {
      const result = await fetchRoster(users[forbidden].token, project.id, DAY1);
      assert.equal(result.response.status, 403, `${forbidden}: ${JSON.stringify(result.body)}`);
      assertValid(validators.error, result.body, `T24-07 forbidden ${forbidden}`);
      assert.equal(result.body.error?.code, "FORBIDDEN");
    }

    const unauth = await fetchRoster(undefined, project.id, DAY1);
    assert.equal(unauth.response.status, 401);
    assertValid(validators.error, unauth.body, "T24-07 unauth");
    assert.equal(unauth.body.error?.code, "UNAUTHENTICATED");

    const invalidQueries = [
      `/attendance/roster?date=${DAY1}`,
      `/attendance/roster?projectId=bad&date=${DAY1}`,
      `/attendance/roster?projectId=${project.id}&date=2026-02-30`,
      `/attendance/roster?projectId=${project.id}&date=bad`,
    ];
    for (const pathName of invalidQueries) {
      const result = await invoke(
        getRoster as Handler,
        makeRequest("GET", pathName, { token: users.ADMIN.token }),
      );
      assert.equal(result.response.status, 400, `${pathName}: ${JSON.stringify(result.body)}`);
      assertValid(validators.error, result.body, `T24-07 invalid ${pathName}`);
      assert.equal(result.body.error?.code, "VALIDATION_FAILED");
    }

    const unknownProject = await fetchRoster(
      users.ADMIN.token,
      randomUUID(),
      DAY1,
    );
    assert.equal(unknownProject.response.status, 404);
    assertValid(validators.error, unknownProject.body, "T24-07 unknown project");
    assert.equal(unknownProject.body.error?.code, "NOT_FOUND");

    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: "Other T24 Org" },
    });
    const foreignProject = await createProject(prisma, otherOrgId);
    const foreign = await fetchRoster(users.ADMIN.token, foreignProject.id, DAY1);
    assert.equal(foreign.response.status, 404);
    assertValid(validators.error, foreign.body, "T24-07 foreign project");
    assert.equal(foreign.body.error?.code, "NOT_FOUND");
  });
});

test("T24-08 markAttendance snapshots rates, source, leave type and audit", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId, {
      billRatePaise: BigInt(120000),
      costRatePaise: BigInt(80000),
      nightAllowancePaise: BigInt(10000),
      otherAllowancePaise: BigInt(5000),
    });
    const admin = await createUser(prisma, orgId, "ADMIN");
    const adminToken = await loginUser(admin);
    const employee1 = await createUser(prisma, orgId, "EMPLOYEE");
    const employee2 = await createUser(prisma, orgId, "EMPLOYEE");
    const employee3 = await createUser(prisma, orgId, "EMPLOYEE");
    const placement1 = await createPlacement(prisma, orgId, {
      employeeId: employee1.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: admin.id,
    });
    const placement2 = await createPlacement(prisma, orgId, {
      employeeId: employee2.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: admin.id,
      costRatePaise: BigInt(70000),
      billRatePaise: BigInt(110000),
      nightAllowancePaise: BigInt(12000),
      otherAllowancePaise: BigInt(2000),
      defaultNightShift: true,
    });
    const placement3 = await createPlacement(prisma, orgId, {
      employeeId: employee3.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: admin.id,
    });
    const leaveType = await prisma.leave_type.create({
      data: {
        org_id: orgId,
        code: `T24_L_${randomUUID().slice(0, 6).toUpperCase()}`,
        name: "Paid Leave",
        paid: true,
        billable: false,
      },
    });

    const result = await postBatch(
      adminToken,
      batchBody({
        projectId: project.id,
        source: "ANDROID_OFFLINE",
        rows: [
          markRow(placement1.id, {
            status: "PRESENT",
            isNightShift: true,
            baseVersion: 0,
          }),
          markRow(placement2.id, {
            status: "PRESENT",
            isNightShift: false,
            baseVersion: 0,
          }),
          markRow(placement3.id, {
            status: "LEAVE",
            isNightShift: false,
            leaveTypeId: leaveType.id,
            baseVersion: 0,
          }),
        ],
      }),
      randomUUID(),
    );
    assert.equal(result.response.status, 200, JSON.stringify(result.body));
    assertValid(validators.success.markAttendance, result.body, "T24-08");
    const data = result.body.data as BatchResult;
    assert.equal(data.accepted.length, 3);
    assert.equal(data.rejected.length, 0);

    const rows = await prisma.attendance_day.findMany({
      where: { org_id: orgId },
    });
    assert.equal(rows.length, 3);
    const row1 = rows.find((row) => row.placement_id === placement1.id)!;
    assert.equal(row1.employee_id, employee1.id);
    assert.equal(row1.work_date.toISOString().slice(0, 10), DAY1);
    assert.equal(row1.shift_no, 1);
    assert.equal(row1.status, "PRESENT");
    assert.equal(row1.is_night_shift, true);
    assert.equal(row1.cost_rate_paise, BigInt(80000));
    assert.equal(row1.bill_rate_paise, BigInt(120000));
    assert.equal(row1.night_allowance_paise, BigInt(10000));
    assert.equal(row1.other_allowance_paise, BigInt(5000));
    assert.equal(row1.mark_source, "ANDROID_OFFLINE");
    assert.deepEqual(row1.billable_allowance_keys, []);
    assert.equal(row1.marked_by_id, admin.id);
    assert.equal(row1.version, 1);

    const row2 = rows.find((row) => row.placement_id === placement2.id)!;
    assert.equal(row2.cost_rate_paise, BigInt(70000));
    assert.equal(row2.bill_rate_paise, BigInt(110000));
    assert.equal(row2.night_allowance_paise, BigInt(0));
    assert.equal(row2.other_allowance_paise, BigInt(2000));
    assert.equal(row2.is_night_shift, false);
    assert.equal(row2.mark_source, "ANDROID_OFFLINE");

    const row3 = rows.find((row) => row.placement_id === placement3.id)!;
    assert.equal(row3.status, "LEAVE");
    assert.equal(row3.leave_type_id, leaveType.id);
    assert.equal(row3.night_allowance_paise, BigInt(0));
    assert.equal(row3.other_allowance_paise, BigInt(5000));

    const audits = await prisma.security_audit_log.findMany({
      where: { org_id: orgId, action: "attendance.mark" },
    });
    assert.equal(audits.length, 1);
    assert.equal(audits[0]!.actor_id, admin.id);
    assert.equal(audits[0]!.entity_type, "project");
    assert.equal(audits[0]!.entity_id, project.id);
    assert.equal(audits[0]!.result, "ALLOW");
    assert.equal(audits[0]!.request_id, result.body.requestId);
    const metadata = audits[0]!.metadata as Record<string, unknown>;
    assert.equal(metadata.acceptedCount, 3);
    assert.equal(metadata.rejectedCount, 0);
    assert.equal(metadata.date, DAY1);
    assert.equal(metadata.source, "ANDROID_OFFLINE");
  });
});

test("T24-09 markAttendance covers forbidden roles and invalid input", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId);
    const users = await createTokens(prisma, orgId);
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const placement = await createPlacement(prisma, orgId, {
      employeeId: employee.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: users.SUPERVISOR.id,
    });
    const validBody = batchBody({
      projectId: project.id,
      rows: [markRow(placement.id)],
    });

    for (const forbidden of ["EMPLOYEE", "VIEWER"] as const) {
      const result = await postBatch(
        users[forbidden].token,
        validBody,
        randomUUID(),
      );
      assert.equal(result.response.status, 403, `${forbidden}: ${JSON.stringify(result.body)}`);
      assertValid(validators.error, result.body, `T24-09 forbidden ${forbidden}`);
      assert.equal(result.body.error?.code, "FORBIDDEN");
    }

    const unauth = await postBatch(undefined, validBody, randomUUID());
    assert.equal(unauth.response.status, 401);
    assertValid(validators.error, unauth.body, "T24-09 unauth");
    assert.equal(unauth.body.error?.code, "UNAUTHENTICATED");

    const noKey = await postBatch(users.ADMIN.token, validBody);
    assert.equal(noKey.response.status, 400, JSON.stringify(noKey.body));
    assertValid(validators.error, noKey.body, "T24-09 no key");
    assert.equal(noKey.body.error?.code, "VALIDATION_FAILED");

    const badKey = await postBatch(users.ADMIN.token, validBody, "not-a-uuid");
    assert.equal(badKey.response.status, 400, JSON.stringify(badKey.body));
    assertValid(validators.error, badKey.body, "T24-09 bad key");
    assert.equal(badKey.body.error?.code, "VALIDATION_FAILED");

    const invalidBodies: unknown[] = [
      {},
      batchBody({ projectId: project.id, rows: [] }),
      batchBody({
        projectId: project.id,
        rows: [markRow(placement.id, { status: "PRESENT2" })],
      }),
      batchBody({
        projectId: project.id,
        rows: [markRow(placement.id, { isNightShift: "no" })],
      }),
      batchBody({
        projectId: project.id,
        rows: [markRow(placement.id, { baseVersion: -1 })],
      }),
      batchBody({
        projectId: project.id,
        rows: [markRow(placement.id), markRow(placement.id)],
      }),
      batchBody({
        projectId: project.id,
        source: "FAX",
        rows: [markRow(placement.id)],
      }),
      batchBody({
        projectId: project.id,
        date: "2026-02-30",
        rows: [markRow(placement.id)],
      }),
      batchBody({
        projectId: project.id,
        date: "2999-01-01",
        rows: [markRow(placement.id)],
      }),
    ];
    for (const [index, body] of invalidBodies.entries()) {
      const result = await postBatch(users.ADMIN.token, body, randomUUID());
      assert.equal(
        result.response.status,
        400,
        `invalid body ${index}: ${JSON.stringify(result.body)}`,
      );
      assertValid(validators.error, result.body, `T24-09 invalid ${index}`);
      assert.equal(result.body.error?.code, "VALIDATION_FAILED");
    }

    const unknownProject = await postBatch(
      users.ADMIN.token,
      batchBody({ projectId: randomUUID(), rows: [markRow(placement.id)] }),
      randomUUID(),
    );
    assert.equal(unknownProject.response.status, 404);
    assertValid(validators.error, unknownProject.body, "T24-09 unknown project");
    assert.equal(unknownProject.body.error?.code, "NOT_FOUND");

    const badLeave = await postBatch(
      users.ADMIN.token,
      batchBody({
        projectId: project.id,
        rows: [
          markRow(placement.id, {
            status: "LEAVE",
            leaveTypeId: randomUUID(),
          }),
        ],
      }),
      randomUUID(),
    );
    assert.equal(badLeave.response.status, 200, JSON.stringify(badLeave.body));
    assertValid(validators.success.markAttendance, badLeave.body, "T24-09 bad leave");
    const badLeaveData = badLeave.body.data as BatchResult;
    assert.equal(badLeaveData.accepted.length, 0);
    assert.equal(badLeaveData.rejected.length, 1);
    assert.equal(badLeaveData.rejected[0]!.code, "VALIDATION_FAILED");

    const otherProject = await createProject(prisma, orgId, "Other Project");
    const otherDate = "2026-02-10";
    // A separate employee: placement has an exclusion constraint on
    // (employee_id, daterange), so one employee cannot hold two overlapping
    // placements.
    const otherProjectEmployee = await createUser(
      prisma,
      orgId,
      "EMPLOYEE",
      "Other Project Person",
    );
    const inactivePlacement = await createPlacement(prisma, orgId, {
      employeeId: otherProjectEmployee.id,
      projectId: otherProject.id,
      jobRoleId: role.id,
      supervisorId: users.SUPERVISOR.id,
      startDate: otherDate,
    });
    const wrongPlacement = await postBatch(
      users.ADMIN.token,
      batchBody({
        projectId: project.id,
        rows: [markRow(inactivePlacement.id)],
      }),
      randomUUID(),
    );
    assert.equal(wrongPlacement.response.status, 200);
    assertValid(
      validators.success.markAttendance,
      wrongPlacement.body,
      "T24-09 wrong placement",
    );
    const wrongPlacementData = wrongPlacement.body.data as BatchResult;
    assert.equal(wrongPlacementData.accepted.length, 0);
    assert.equal(wrongPlacementData.rejected.length, 1);
    assert.equal(wrongPlacementData.rejected[0]!.code, "NOT_FOUND");

    const count = await prisma.attendance_day.count({ where: { org_id: orgId } });
    assert.equal(count, 0);
  });
});

test("T24-10 markAttendance replay returns stored result and rejects changed body", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId);
    const admin = await createUser(prisma, orgId, "ADMIN");
    const adminToken = await loginUser(admin);
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const placement = await createPlacement(prisma, orgId, {
      employeeId: employee.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: admin.id,
    });
    const body = batchBody({
      projectId: project.id,
      rows: [markRow(placement.id)],
    });
    const key = randomUUID();
    const first = await postBatch(adminToken, body, key);
    assert.equal(first.response.status, 200, JSON.stringify(first.body));
    assertValid(validators.success.markAttendance, first.body, "T24-10 first");
    const firstData = first.body.data as BatchResult;
    assert.equal(firstData.accepted.length, 1);

    const replay = await postBatch(adminToken, body, key);
    assert.equal(replay.response.status, 200, JSON.stringify(replay.body));
    assertValid(validators.success.markAttendance, replay.body, "T24-10 replay");
    assert.deepEqual(replay.body.data, firstData);
    assert.equal(replay.body.requestId, first.body.requestId);

    const rows = await prisma.attendance_day.findMany({
      where: { org_id: orgId },
    });
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.version, 1);

    const audits = await prisma.security_audit_log.count({
      where: { org_id: orgId, action: "attendance.mark" },
    });
    assert.equal(audits, 1);

    const changedBody = batchBody({
      projectId: project.id,
      rows: [markRow(placement.id, { status: "HALF_DAY" })],
    });
    const conflict = await postBatch(adminToken, changedBody, key);
    assert.equal(conflict.response.status, 409, JSON.stringify(conflict.body));
    assertValid(validators.error, conflict.body, "T24-10 conflict");
    assert.equal(conflict.body.error?.code, "IDEMPOTENCY_CONFLICT");
    const afterConflict = await prisma.attendance_day.findMany({
      where: { org_id: orgId },
    });
    assert.equal(afterConflict.length, 1);
    assert.equal(afterConflict[0]!.status, "PRESENT");
    assert.equal(afterConflict[0]!.version, 1);
  });
});

test("T24-11 getMyAttendance returns own month rows with paid and billed flags and pagination", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId);
    const admin = await createUser(prisma, orgId, "ADMIN");
    const adminToken = await loginUser(admin);
    const supervisor = await createUser(prisma, orgId, "SUPERVISOR");
    const employee1 = await createUser(prisma, orgId, "EMPLOYEE");
    const employee2 = await createUser(prisma, orgId, "EMPLOYEE");
    const placement1 = await createPlacement(prisma, orgId, {
      employeeId: employee1.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: supervisor.id,
      startDate: "2026-01-01",
      endDate: "2026-12-31",
    });
    const placement2 = await createPlacement(prisma, orgId, {
      employeeId: employee2.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: supervisor.id,
      startDate: "2026-01-01",
      endDate: "2026-12-31",
    });

    await postMark(
      adminToken,
      batchBody({
        projectId: project.id,
        date: "2026-01-31",
        rows: [markRow(placement1.id)],
      }),
    );
    await postMark(
      adminToken,
      batchBody({
        projectId: project.id,
        date: DAY1,
        rows: [markRow(placement1.id, { isNightShift: true })],
      }),
    );
    await postMark(
      adminToken,
      batchBody({
        projectId: project.id,
        date: DAY2,
        rows: [markRow(placement1.id, { status: "ABSENT" })],
      }),
    );
    await postMark(
      adminToken,
      batchBody({
        projectId: project.id,
        date: DAY1,
        rows: [markRow(placement2.id)],
      }),
    );

    const employeeToken = await loginUser(employee1);
    const result = await fetchMyAttendance(employeeToken, "month=2026-02");
    assert.equal(result.response.status, 200, JSON.stringify(result.body));
    assertValid(validators.success.getMyAttendance, result.body, "T24-11");
    const days = result.body.data as MyAttendanceDay[];
    assert.equal(days.length, 2);
    assert.deepEqual(
      days.map((day) => day.workDate),
      [DAY1, DAY2],
    );
    assert.equal(days[0]!.employeeId, employee1.id);
    assert.equal(days[0]!.placementId, placement1.id);
    assert.equal(days[0]!.status, "PRESENT");
    assert.equal(days[0]!.isNightShift, true);
    assert.equal(days[0]!.version, 1);
    assert.equal(days[0]!.paid, true);
    assert.equal(days[0]!.billed, true);
    assert.equal(days[1]!.employeeId, employee1.id);
    assert.equal(days[1]!.status, "ABSENT");
    assert.equal(days[1]!.isNightShift, false);
    assert.equal(days[1]!.paid, false);
    assert.equal(days[1]!.billed, false);
    assert.equal(days.some((day) => day.employeeId === employee2.id), false);

    const page1 = await fetchMyAttendance(
      employeeToken,
      "month=2026-02&limit=1",
    );
    assert.equal(page1.response.status, 200, JSON.stringify(page1.body));
    assertValid(validators.success.getMyAttendance, page1.body, "T24-11 page1");
    const page1Days = page1.body.data as MyAttendanceDay[];
    assert.equal(page1Days.length, 1);
    assert.equal(page1Days[0]!.workDate, DAY1);
    assert.equal(page1.body.meta?.hasMore, true);
    assert.equal(typeof page1.body.meta?.nextCursor, "string");

    const page2 = await fetchMyAttendance(
      employeeToken,
      `month=2026-02&limit=1&cursor=${encodeURIComponent(page1.body.meta!.nextCursor!)}`,
    );
    assert.equal(page2.response.status, 200, JSON.stringify(page2.body));
    assertValid(validators.success.getMyAttendance, page2.body, "T24-11 page2");
    const page2Days = page2.body.data as MyAttendanceDay[];
    assert.equal(page2Days.length, 1);
    assert.equal(page2Days[0]!.workDate, DAY2);
    assert.equal(page2.body.meta?.hasMore, false);

    const empty = await fetchMyAttendance(
      employeeToken,
      "month=2026-04",
    );
    assert.equal(empty.response.status, 200);
    assertValid(validators.success.getMyAttendance, empty.body, "T24-11 empty");
    assert.deepEqual(empty.body.data, []);
    assert.equal(empty.body.meta?.hasMore, false);
  });
});

test("T24-12 getMyAttendance covers forbidden roles and invalid input", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const users = await createTokens(prisma, orgId);

    const success = await fetchMyAttendance(
      users.EMPLOYEE.token,
      "month=2026-02",
    );
    assert.equal(success.response.status, 200, JSON.stringify(success.body));
    assertValid(validators.success.getMyAttendance, success.body, "T24-12 ok");
    assert.deepEqual(success.body.data, []);
    assert.equal(success.body.meta?.hasMore, false);

    for (const forbidden of [
      "SUPER_ADMIN",
      "ADMIN",
      "SUPERVISOR",
      "VIEWER",
    ] as const) {
      const result = await fetchMyAttendance(
        users[forbidden].token,
        "month=2026-02",
      );
      assert.equal(result.response.status, 403, `${forbidden}: ${JSON.stringify(result.body)}`);
      assertValid(validators.error, result.body, `T24-12 forbidden ${forbidden}`);
      assert.equal(result.body.error?.code, "FORBIDDEN");
    }

    const unauth = await fetchMyAttendance(undefined, "month=2026-02");
    assert.equal(unauth.response.status, 401);
    assertValid(validators.error, unauth.body, "T24-12 unauth");
    assert.equal(unauth.body.error?.code, "UNAUTHENTICATED");

    const invalidQueries = [
      "",
      "month=2026-13",
      "month=2026-2",
      "month=bad",
      "month=2026-02&limit=0",
      "month=2026-02&limit=201",
      "month=2026-02&limit=abc",
      "month=2026-02&cursor=not-a-cursor",
    ];
    for (const query of invalidQueries) {
      const result = await fetchMyAttendance(users.EMPLOYEE.token, query);
      assert.equal(
        result.response.status,
        400,
        `${query}: ${JSON.stringify(result.body)}`,
      );
      assertValid(validators.error, result.body, `T24-12 invalid ${query}`);
      assert.equal(result.body.error?.code, "VALIDATION_FAILED");
    }
  });
});
