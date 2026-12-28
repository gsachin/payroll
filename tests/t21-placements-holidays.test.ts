import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test, { after } from "node:test";

import bcrypt from "bcryptjs";

import {
  GET as listPlacements,
  POST as createPlacement,
} from "../src/app/api/mobile/v1/placements/route";
import { PATCH as updatePlacement } from "../src/app/api/mobile/v1/placements/[id]/route";
import {
  GET as listHolidays,
  POST as createHoliday,
} from "../src/app/api/mobile/v1/holidays/route";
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

process.env.AUTH_SECRET ??= "t21-test-secret-0123456789abcdef";

const ROLES = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "EMPLOYEE",
  "VIEWER",
] as const;
type TestRole = (typeof ROLES)[number];

after(async () => {
  await disconnectTargetPrisma();
});

function requireAdminUrl(): string {
  if (!adminUrl) {
    throw new Error(
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T21 tests",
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
  const name = `erp_t21_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
      data: { id: orgId, name: `T21 Organization ${orgId}` },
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
};

async function createUser(
  prisma: TestPrisma,
  orgId: string,
  role: TestRole,
  password = "Password123!",
): Promise<TestUser> {
  const id = randomUUID();
  const email = `t21-${id}@example.test`;
  await prisma.user_account.create({
    data: {
      id,
      org_id: orgId,
      role,
      full_name: `T21 ${role}`,
      email,
      password_hash: await bcrypt.hash(password, 4),
      status: "ACTIVE",
    },
  });
  await prisma.$executeRaw`
    INSERT INTO user_scope (user_id, scope_type, scope_id)
    VALUES (${id}::uuid, 'ORG', NULL)
  `;
  return { id, email, password, role };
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
      listPlacements: success("/placements", "get"),
      createPlacement: success("/placements", "post"),
      updatePlacement: success("/placements/{id}", "patch"),
      listHolidays: success("/holidays", "get"),
      createHoliday: success("/holidays", "post"),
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
    "x-forwarded-for": "203.0.113.81",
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

async function loginUser(user: TestUser): Promise<string> {
  const result = await invoke(
    login as Handler,
    makeRequest("POST", "/auth/login", {
      body: {
        identifier: user.email,
        password: user.password,
        deviceId: `device-${user.id}`,
        sharedDevice: false,
      },
    }),
  );
  assert.equal(result.response.status, 200, JSON.stringify(result.body));
  return (result.body.data as { accessToken: string }).accessToken;
}

type PlacementDto = {
  id: string;
  employeeId: string;
  projectId: string;
  jobRoleId: string;
  supervisorId?: string;
  startDate: string;
  endDate?: string;
  endReason?: string;
  billRatePaise?: number;
  costRatePaise?: number;
  nightAllowancePaise?: number;
  otherAllowancePaise?: number;
  defaultNightShift: boolean;
  weeklyOffDays: number[];
  version: number;
};

type HolidayDto = {
  id: string;
  projectId?: string;
  date: string;
  name: string;
  paid: boolean;
  billable: boolean;
};

async function seedWorkSetup(
  prisma: TestPrisma,
  orgId: string,
): Promise<{
  employee: TestUser;
  supervisor: TestUser;
  project: { id: string };
  internalProject: { id: string };
  jobRole: { id: string };
}> {
  const employee = await createUser(prisma, orgId, "EMPLOYEE");
  const supervisor = await createUser(prisma, orgId, "SUPERVISOR");
  const project = await prisma.project.create({
    data: {
      org_id: orgId,
      kind: "INTERNAL",
      name: `T21 Project ${randomUUID()}`,
      status: "ACTIVE",
      start_date: new Date("2026-01-01T00:00:00.000Z"),
    },
    select: { id: true },
  });
  const internalProject = await prisma.project.create({
    data: {
      org_id: orgId,
      kind: "INTERNAL",
      name: `T21 Internal ${randomUUID()}`,
      status: "ACTIVE",
      start_date: new Date("2026-01-01T00:00:00.000Z"),
    },
    select: { id: true },
  });
  const jobRole = await prisma.job_role.create({
    data: {
      org_id: orgId,
      code: `T21_${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`,
      name: "Security Guard",
      bill_rate_paise: BigInt(60000),
      cost_rate_paise: BigInt(50000),
      night_allowance_paise: BigInt(5000),
      other_allowance_paise: BigInt(1000),
    },
    select: { id: true },
  });
  return { employee, supervisor, project, internalProject, jobRole };
}

function placementBody(
  setup: {
    employee: { id: string };
    supervisor: { id: string };
    project: { id: string };
    jobRole: { id: string };
  },
  overrides: Record<string, unknown> = {},
) {
  return {
    employeeId: setup.employee.id,
    projectId: setup.project.id,
    jobRoleId: setup.jobRole.id,
    startDate: "2026-02-01",
    ...overrides,
  };
}

function placementUpdateBody(
  placement: PlacementDto,
  overrides: Record<string, unknown> = {},
) {
  return {
    employeeId: placement.employeeId,
    projectId: placement.projectId,
    jobRoleId: placement.jobRoleId,
    ...(placement.supervisorId ? { supervisorId: placement.supervisorId } : {}),
    startDate: placement.startDate,
    ...(placement.endDate ? { endDate: placement.endDate } : {}),
    ...(placement.endReason ? { endReason: placement.endReason } : {}),
    ...(placement.billRatePaise !== undefined
      ? { billRatePaise: placement.billRatePaise }
      : {}),
    ...(placement.costRatePaise !== undefined
      ? { costRatePaise: placement.costRatePaise }
      : {}),
    ...(placement.nightAllowancePaise !== undefined
      ? { nightAllowancePaise: placement.nightAllowancePaise }
      : {}),
    ...(placement.otherAllowancePaise !== undefined
      ? { otherAllowancePaise: placement.otherAllowancePaise }
      : {}),
    defaultNightShift: placement.defaultNightShift,
    weeklyOffDays: placement.weeklyOffDays,
    version: placement.version,
    ...overrides,
  };
}

async function createPlacementAs(
  token: string,
  body: Record<string, unknown>,
  label = "createPlacement",
): Promise<PlacementDto> {
  const result = await invoke(
    createPlacement as Handler,
    makeRequest("POST", "/placements", {
      token,
      idempotencyKey: randomUUID(),
      body,
    }),
  );
  assert.equal(result.response.status, 200, JSON.stringify(result.body));
  assertValid(validators.success.createPlacement, result.body, label);
  return (result.body as { data: PlacementDto }).data;
}

function holidayBody(overrides: Record<string, unknown> = {}) {
  return {
    date: "2026-03-01",
    name: "Holi",
    paid: true,
    billable: false,
    ...overrides,
  };
}

async function createHolidayAs(
  token: string,
  body: Record<string, unknown>,
  label = "createHoliday",
): Promise<HolidayDto> {
  const result = await invoke(
    createHoliday as Handler,
    makeRequest("POST", "/holidays", {
      token,
      idempotencyKey: randomUUID(),
      body,
    }),
  );
  assert.equal(result.response.status, 200, JSON.stringify(result.body));
  assertValid(validators.success.createHoliday, result.body, label);
  return (result.body as { data: HolidayDto }).data;
}

test("T21-01 overlap with ended placement returns 409", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const setup = await seedWorkSetup(prisma, orgId);
    const token = await loginUser(admin);

    const ended = await createPlacementAs(
      token,
      placementBody(setup, {
        startDate: "2026-01-01",
        endDate: "2026-01-31",
        endReason: "Completed assignment",
      }),
    );
    assert.equal(ended.endDate, "2026-01-31");
    assert.equal(ended.endReason, "Completed assignment");

    const overlappingSameEndDay = await invoke(
      createPlacement as Handler,
      makeRequest("POST", "/placements", {
        token,
        idempotencyKey: randomUUID(),
        body: placementBody(setup, {
          startDate: "2026-01-31",
          endDate: "2026-02-15",
        }),
      }),
    );
    assert.equal(
      overlappingSameEndDay.response.status,
      409,
      JSON.stringify(overlappingSameEndDay.body),
    );
    assertValid(validators.error, overlappingSameEndDay.body, "overlap error");
    assert.equal(overlappingSameEndDay.body.error?.code, "CONFLICT");
    assert.match(
      overlappingSameEndDay.body.error?.message ?? "",
      /overlap/i,
      "overlap error explains the conflict",
    );
    assert.equal(
      overlappingSameEndDay.body.error?.details?.conflictingPlacementId,
      ended.id,
    );

    const overlapInsideEnded = await invoke(
      createPlacement as Handler,
      makeRequest("POST", "/placements", {
        token,
        idempotencyKey: randomUUID(),
        body: placementBody(setup, {
          startDate: "2026-01-15",
          endDate: "2026-02-15",
        }),
      }),
    );
    assert.equal(overlapInsideEnded.response.status, 409);
    assert.equal(overlapInsideEnded.body.error?.code, "CONFLICT");
    assert.equal(
      await prisma.placement.count({
        where: { org_id: orgId, employee_id: setup.employee.id },
      }),
      1,
      "rejected overlaps are not stored",
    );

    const nextDay = await createPlacementAs(
      token,
      placementBody(setup, {
        startDate: "2026-02-01",
        endDate: "2026-02-28",
      }),
    );
    assert.equal(nextDay.startDate, "2026-02-01");

    const updateOverlap = await invoke(
      updatePlacement as Handler,
      makeRequest("PATCH", `/placements/${nextDay.id}`, {
        token,
        idempotencyKey: randomUUID(),
        body: placementUpdateBody(nextDay, { startDate: "2026-01-20" }),
      }),
      { id: nextDay.id },
    );
    assert.equal(updateOverlap.response.status, 409);
    assertValid(validators.error, updateOverlap.body, "update overlap error");
    assert.equal(updateOverlap.body.error?.code, "CONFLICT");
    assert.match(updateOverlap.body.error?.message ?? "", /overlap/i);
    const unchanged = await prisma.placement.findUniqueOrThrow({
      where: { id: nextDay.id },
    });
    assert.equal(unchanged.version, nextDay.version);
    assert.equal(unchanged.start_date.toISOString().slice(0, 10), "2026-02-01");
  });
});

test("T21-02 shortening past marked days is refused with a clear message", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const setup = await seedWorkSetup(prisma, orgId);
    const token = await loginUser(admin);

    const placement = await createPlacementAs(
      token,
      placementBody(setup, {
        startDate: "2026-01-01",
        endDate: "2026-02-28",
      }),
    );
    const day = await prisma.attendance_day.create({
      data: {
        org_id: orgId,
        employee_id: setup.employee.id,
        placement_id: placement.id,
        work_date: new Date("2026-01-20T00:00:00.000Z"),
        status: "PRESENT",
        is_night_shift: false,
        cost_rate_paise: BigInt(50000),
        bill_rate_paise: BigInt(60000),
        night_allowance_paise: BigInt(0),
        other_allowance_paise: BigInt(1000),
        marked_by_id: admin.id,
        mark_source: "WEB",
      },
    });

    const shortenEnd = await invoke(
      updatePlacement as Handler,
      makeRequest("PATCH", `/placements/${placement.id}`, {
        token,
        idempotencyKey: randomUUID(),
        body: placementUpdateBody(placement, { endDate: "2026-01-10" }),
      }),
      { id: placement.id },
    );
    assert.equal(
      shortenEnd.response.status,
      422,
      JSON.stringify(shortenEnd.body),
    );
    assertValid(validators.error, shortenEnd.body, "shorten placement error");
    assert.equal(shortenEnd.body.error?.code, "BUSINESS_RULE");
    assert.match(
      shortenEnd.body.error?.message ?? "",
      /attendance/i,
      "error clearly mentions attendance",
    );
    assert.equal(shortenEnd.body.error?.details?.attendanceDayId, day.id);

    const shortenStart = await invoke(
      updatePlacement as Handler,
      makeRequest("PATCH", `/placements/${placement.id}`, {
        token,
        idempotencyKey: randomUUID(),
        body: placementUpdateBody(placement, { startDate: "2026-01-21" }),
      }),
      { id: placement.id },
    );
    assert.equal(shortenStart.response.status, 422);
    assert.equal(shortenStart.body.error?.code, "BUSINESS_RULE");
    assert.match(shortenStart.body.error?.message ?? "", /attendance/i);

    const unchanged = await prisma.placement.findUniqueOrThrow({
      where: { id: placement.id },
    });
    assert.equal(unchanged.start_date.toISOString().slice(0, 10), "2026-01-01");
    assert.equal(unchanged.end_date?.toISOString().slice(0, 10), "2026-02-28");
    assert.equal(unchanged.version, 1);

    const coversDay = await invoke(
      updatePlacement as Handler,
      makeRequest("PATCH", `/placements/${placement.id}`, {
        token,
        idempotencyKey: randomUUID(),
        body: placementUpdateBody(placement, { endDate: "2026-01-25" }),
      }),
      { id: placement.id },
    );
    assert.equal(coversDay.response.status, 200, JSON.stringify(coversDay.body));
    assertValid(validators.success.updatePlacement, coversDay.body, "cover day");
    const updated = (coversDay.body as { data: PlacementDto }).data;
    assert.equal(updated.endDate, "2026-01-25");
  });
});

test("T21-03 cross-organisation id returns 404", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const setup = await seedWorkSetup(prisma, orgId);
    const token = await loginUser(admin);
    const placement = await createPlacementAs(token, placementBody(setup));

    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T21 Other ${otherOrgId}` },
    });
    const otherAdmin = await createUser(prisma, otherOrgId, "ADMIN");
    const otherToken = await loginUser(otherAdmin);

    const crossOrgUpdate = await invoke(
      updatePlacement as Handler,
      makeRequest("PATCH", `/placements/${placement.id}`, {
        token: otherToken,
        idempotencyKey: randomUUID(),
        body: placementUpdateBody(placement, { endReason: "Cross org" }),
      }),
      { id: placement.id },
    );
    assert.equal(
      crossOrgUpdate.response.status,
      404,
      JSON.stringify(crossOrgUpdate.body),
    );
    assertValid(validators.error, crossOrgUpdate.body, "cross-org update");
    assert.equal(crossOrgUpdate.body.error?.code, "NOT_FOUND");

    const missing = await invoke(
      updatePlacement as Handler,
      makeRequest("PATCH", `/placements/${randomUUID()}`, {
        token: otherToken,
        idempotencyKey: randomUUID(),
        body: placementUpdateBody(placement, { endReason: "Missing" }),
      }),
      { id: randomUUID() },
    );
    assert.equal(missing.response.status, 404);
    assert.equal(missing.body.error?.code, "NOT_FOUND");

    const otherList = await invoke(
      listPlacements as Handler,
      makeRequest("GET", `/placements?employeeId=${setup.employee.id}`, {
        token: otherToken,
      }),
    );
    assert.equal(otherList.response.status, 200);
    assertValid(validators.success.listPlacements, otherList.body, "other list");
    assert.deepEqual((otherList.body as { data: PlacementDto[] }).data, []);

    const row = await prisma.placement.findUniqueOrThrow({
      where: { id: placement.id },
    });
    assert.equal(row.org_id, orgId);
    assert.equal(row.end_reason, null);
  });
});

test("T21 listPlacements covers roles, filters, pagination, validation and audit scope", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const users = new Map<TestRole, TestUser>();
    const tokens = new Map<TestRole, string>();
    for (const role of ROLES) {
      const user = await createUser(prisma, orgId, role);
      users.set(role, user);
      tokens.set(role, await loginUser(user));
    }
    const admin = users.get("ADMIN")!;
    const setup = await seedWorkSetup(prisma, orgId);
    const extraEmployee = await createUser(prisma, orgId, "EMPLOYEE");
    const token = tokens.get("ADMIN")!;

    const first = await createPlacementAs(
      token,
      placementBody(setup, {
        employeeId: setup.employee.id,
        startDate: "2026-01-01",
        endDate: "2026-01-31",
      }),
    );
    const second = await createPlacementAs(
      token,
      placementBody(setup, {
        employeeId: extraEmployee.id,
        startDate: "2026-02-01",
        endDate: "2026-02-28",
      }),
    );

    for (const role of ROLES) {
      const listed = await invoke(
        listPlacements as Handler,
        makeRequest("GET", "/placements", { token: tokens.get(role)! }),
      );
      if (role === "SUPER_ADMIN" || role === "ADMIN" || role === "SUPERVISOR") {
        assert.equal(
          listed.response.status,
          200,
          `${role}: ${JSON.stringify(listed.body)}`,
        );
        assertValid(
          validators.success.listPlacements,
          listed.body,
          `listPlacements ${role}`,
        );
      } else {
        assert.equal(listed.response.status, 403, `${role} forbidden`);
        assertValid(validators.error, listed.body, "listPlacements forbidden");
        assert.equal(listed.body.error?.code, "FORBIDDEN");
      }
    }

    const unauthenticated = await invoke(
      listPlacements as Handler,
      makeRequest("GET", "/placements"),
    );
    assert.equal(unauthenticated.response.status, 401);

    const filteredByProject = await invoke(
      listPlacements as Handler,
      makeRequest("GET", `/placements?projectId=${setup.project.id}`, {
        token,
      }),
    );
    assert.equal(filteredByProject.response.status, 200);
    assert.deepEqual(
      (filteredByProject.body as { data: PlacementDto[] }).data
        .map((p) => p.id)
        .sort(),
      [first.id, second.id].sort(),
    );

    const filteredByEmployee = await invoke(
      listPlacements as Handler,
      makeRequest(
        "GET",
        `/placements?projectId=${setup.project.id}&employeeId=${setup.employee.id}`,
        { token },
      ),
    );
    assert.equal(filteredByEmployee.response.status, 200);
    assert.deepEqual(
      (filteredByEmployee.body as { data: PlacementDto[] }).data.map(
        (p) => p.id,
      ),
      [first.id],
    );

    const filteredByDate = await invoke(
      listPlacements as Handler,
      makeRequest("GET", "/placements?date=2026-01-15", { token }),
    );
    assert.equal(filteredByDate.response.status, 200);
    assert.deepEqual(
      (filteredByDate.body as { data: PlacementDto[] }).data.map((p) => p.id),
      [first.id],
    );

    const outsideDate = await invoke(
      listPlacements as Handler,
      makeRequest("GET", "/placements?date=2027-01-01", { token }),
    );
    assert.equal(outsideDate.response.status, 200);
    assert.deepEqual((outsideDate.body as { data: PlacementDto[] }).data, []);

    const firstPage = await invoke(
      listPlacements as Handler,
      makeRequest("GET", "/placements?limit=1", { token }),
    );
    assert.equal(firstPage.response.status, 200);
    assertValid(
      validators.success.listPlacements,
      firstPage.body,
      "listPlacements first page",
    );
    const pageRows = (firstPage.body as { data: PlacementDto[] }).data;
    assert.equal(pageRows.length, 1);
    assert.equal(firstPage.body.meta?.hasMore, true);
    assert.equal(typeof firstPage.body.meta?.nextCursor, "string");

    const secondPage = await invoke(
      listPlacements as Handler,
      makeRequest(
        "GET",
        `/placements?limit=1&cursor=${encodeURIComponent(firstPage.body.meta!.nextCursor!)}`,
        { token },
      ),
    );
    assert.equal(secondPage.response.status, 200);
    const secondRows = (secondPage.body as { data: PlacementDto[] }).data;
    assert.equal(secondRows.length, 1);
    assert.notEqual(secondRows[0]!.id, pageRows[0]!.id);
    assert.equal(secondPage.body.meta?.hasMore, false);

    const invalidQueries = [
      "/placements?projectId=bad",
      "/placements?employeeId=bad",
      "/placements?date=2026-02-30",
      "/placements?limit=0",
      "/placements?limit=500",
      "/placements?cursor=bad-cursor",
    ];
    for (const query of invalidQueries) {
      const invalid = await invoke(
        listPlacements as Handler,
        makeRequest("GET", query, { token }),
      );
      assert.equal(invalid.response.status, 400, query);
      assertValid(validators.error, invalid.body, `invalid query ${query}`);
      assert.equal(invalid.body.error?.code, "VALIDATION_FAILED");
      assert.ok((invalid.body.error?.fields?.length ?? 0) > 0, query);
    }

    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T21 Other List ${otherOrgId}` },
    });
    const otherAdmin = await createUser(prisma, otherOrgId, "ADMIN");
    const otherToken = await loginUser(otherAdmin);
    const otherList = await invoke(
      listPlacements as Handler,
      makeRequest("GET", "/placements", { token: otherToken }),
    );
    assert.equal(otherList.response.status, 200);
    assert.deepEqual((otherList.body as { data: PlacementDto[] }).data, []);

    const auditCount = await prisma.security_audit_log.count({
      where: {
        org_id: orgId,
        action: { in: ["placement.create", "placement.update"] },
        result: "ALLOW",
      },
    });
    assert.ok(auditCount >= 2, `expected placement audits, got ${auditCount}`);
    assert.equal(admin.id, users.get("ADMIN")!.id);
  });
});

test("T21 createPlacement covers roles, validation, overrides, internal projects and replay", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const tokens = new Map<TestRole, string>();
    tokens.set("ADMIN", await loginUser(admin));
    for (const role of ROLES) {
      const user = await createUser(prisma, orgId, role);
      tokens.set(role, await loginUser(user));
    }
    const setup = await seedWorkSetup(prisma, orgId);

    for (const role of ROLES) {
      const employee = await createUser(prisma, orgId, "EMPLOYEE");
      const result = await invoke(
        createPlacement as Handler,
        makeRequest("POST", "/placements", {
          token: tokens.get(role)!,
          idempotencyKey: randomUUID(),
          body: placementBody(
            {
              employee: employee,
              supervisor: setup.supervisor,
              project: setup.project,
              jobRole: setup.jobRole,
            },
            { startDate: "2026-03-01", endDate: "2026-03-31" },
          ),
        }),
      );
      if (role === "SUPER_ADMIN" || role === "ADMIN") {
        assert.equal(
          result.response.status,
          200,
          `${role}: ${JSON.stringify(result.body)}`,
        );
        assertValid(
          validators.success.createPlacement,
          result.body,
          `createPlacement ${role}`,
        );
      } else {
        assert.equal(result.response.status, 403, `${role} forbidden`);
        assertValid(validators.error, result.body, "createPlacement forbidden");
        assert.equal(result.body.error?.code, "FORBIDDEN");
      }
    }

    const adminToken = tokens.get("ADMIN")!;
    const detailedEmployee = await createUser(prisma, orgId, "EMPLOYEE");
    const detailed = await createPlacementAs(
      adminToken,
      placementBody(
        {
          employee: detailedEmployee,
          supervisor: setup.supervisor,
          project: setup.internalProject,
          jobRole: setup.jobRole,
        },
        {
          startDate: "2026-04-01",
          endDate: "2026-06-30",
          endReason: "Site completion",
          supervisorId: setup.supervisor.id,
          billRatePaise: 65000,
          costRatePaise: 55000,
          nightAllowancePaise: 2500,
          otherAllowancePaise: 500,
          defaultNightShift: true,
          weeklyOffDays: [6, 7],
        },
      ),
    );
    assert.equal(detailed.projectId, setup.internalProject.id);
    assert.equal(detailed.supervisorId, setup.supervisor.id);
    assert.equal(detailed.startDate, "2026-04-01");
    assert.equal(detailed.endDate, "2026-06-30");
    assert.equal(detailed.endReason, "Site completion");
    assert.equal(detailed.billRatePaise, 65000);
    assert.equal(detailed.costRatePaise, 55000);
    assert.equal(detailed.nightAllowancePaise, 2500);
    assert.equal(detailed.otherAllowancePaise, 500);
    assert.equal(detailed.defaultNightShift, true);
    assert.deepEqual(detailed.weeklyOffDays, [6, 7]);
    assert.equal(detailed.version, 1);

    const stored = await prisma.placement.findUniqueOrThrow({
      where: { id: detailed.id },
    });
    assert.equal(stored.org_id, orgId);
    assert.equal(stored.project_id, setup.internalProject.id);
    assert.equal(stored.bill_rate_paise, BigInt(65000));
    assert.equal(stored.default_night_shift, true);
    assert.deepEqual(stored.weekly_off_days, [6, 7]);

    const defaultEmployee = await createUser(prisma, orgId, "EMPLOYEE");
    const defaults = await createPlacementAs(
      adminToken,
      placementBody({
        employee: defaultEmployee,
        supervisor: setup.supervisor,
        project: setup.project,
        jobRole: setup.jobRole,
      }),
    );
    assert.equal(defaults.defaultNightShift, false);
    assert.deepEqual(defaults.weeklyOffDays, []);
    assert.equal(defaults.billRatePaise, undefined);
    assert.equal(defaults.endDate, undefined);

    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T21 Other Create ${otherOrgId}` },
    });
    const foreignEmployee = await createUser(prisma, otherOrgId, "EMPLOYEE");
    const foreignProject = await prisma.project.create({
      data: {
        org_id: otherOrgId,
        kind: "INTERNAL",
        name: `Foreign ${randomUUID()}`,
        status: "ACTIVE",
        start_date: new Date("2026-01-01T00:00:00.000Z"),
      },
    });
    const foreignRole = await prisma.job_role.create({
      data: {
        org_id: otherOrgId,
        code: "FOREIGN",
        name: "Foreign Role",
        bill_rate_paise: BigInt(1),
        cost_rate_paise: BigInt(1),
      },
    });

    const employeeForInvalid = await createUser(prisma, orgId, "EMPLOYEE");
    const baseInvalid = () =>
      placementBody({
        employee: employeeForInvalid,
        supervisor: setup.supervisor,
        project: setup.project,
        jobRole: setup.jobRole,
      });

    const invalidPayloads: Array<{
      label: string;
      body: Record<string, unknown>;
      field: string;
    }> = [
      {
        label: "unknown employee",
        body: baseInvalid(),
        field: "employeeId",
      },
      {
        label: "foreign employee",
        body: baseInvalid(),
        field: "employeeId",
      },
      {
        label: "foreign project",
        body: baseInvalid(),
        field: "projectId",
      },
      {
        label: "foreign role",
        body: baseInvalid(),
        field: "jobRoleId",
      },
      {
        label: "foreign supervisor",
        body: baseInvalid(),
        field: "supervisorId",
      },
      {
        label: "end before start",
        body: baseInvalid(),
        field: "endDate",
      },
      {
        label: "negative rate",
        body: baseInvalid(),
        field: "billRatePaise",
      },
      {
        label: "fractional rate",
        body: baseInvalid(),
        field: "costRatePaise",
      },
      {
        label: "bad weekday",
        body: baseInvalid(),
        field: "weeklyOffDays",
      },
      {
        label: "duplicate weekday",
        body: baseInvalid(),
        field: "weeklyOffDays",
      },
      {
        label: "invalid date",
        body: baseInvalid(),
        field: "startDate",
      },
    ];
    invalidPayloads[0]!.body.employeeId = randomUUID();
    invalidPayloads[1]!.body.employeeId = foreignEmployee.id;
    invalidPayloads[2]!.body.projectId = foreignProject.id;
    invalidPayloads[3]!.body.jobRoleId = foreignRole.id;
    invalidPayloads[4]!.body.supervisorId = foreignEmployee.id;
    invalidPayloads[5]!.body.endDate = "2026-01-15";
    invalidPayloads[6]!.body.billRatePaise = -1;
    invalidPayloads[7]!.body.costRatePaise = 12.5;
    invalidPayloads[8]!.body.weeklyOffDays = [8];
    invalidPayloads[9]!.body.weeklyOffDays = [1, 1];
    invalidPayloads[10]!.body.startDate = "2026-02-30";

    for (const { label, body, field } of invalidPayloads) {
      const invalid = await invoke(
        createPlacement as Handler,
        makeRequest("POST", "/placements", {
          token: adminToken,
          idempotencyKey: randomUUID(),
          body,
        }),
      );
      assert.equal(
        invalid.response.status,
        400,
        `${label}: ${JSON.stringify(invalid.body)}`,
      );
      assertValid(validators.error, invalid.body, `invalid placement ${label}`);
      assert.equal(invalid.body.error?.code, "VALIDATION_FAILED", label);
      assert.ok(
        invalid.body.error?.fields?.some(
          (f) => f.path === field || f.path.startsWith(`${field}.`),
        ),
        `${label} expected field ${field}, got ${JSON.stringify(invalid.body)}`,
      );
    }

    const missingRequired = await invoke(
      createPlacement as Handler,
      makeRequest("POST", "/placements", {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: { startDate: "2026-02-01" },
      }),
    );
    assert.equal(missingRequired.response.status, 400);
    assertValid(validators.error, missingRequired.body, "missing required");

    const replayEmployee = await createUser(prisma, orgId, "EMPLOYEE");
    const replayKey = randomUUID();
    const replayPayload = placementBody({
      employee: replayEmployee,
      supervisor: setup.supervisor,
      project: setup.project,
      jobRole: setup.jobRole,
    });
    const created = await invoke(
      createPlacement as Handler,
      makeRequest("POST", "/placements", {
        token: adminToken,
        idempotencyKey: replayKey,
        body: replayPayload,
      }),
    );
    assert.equal(created.response.status, 200, JSON.stringify(created.body));
    assertValid(validators.success.createPlacement, created.body, "create replay");
    const createdDto = (created.body as { data: PlacementDto }).data;

    const replayed = await invoke(
      createPlacement as Handler,
      makeRequest("POST", "/placements", {
        token: adminToken,
        idempotencyKey: replayKey,
        body: replayPayload,
      }),
    );
    assert.equal(replayed.response.status, 200);
    assert.deepEqual(replayed.body, created.body);
    assert.equal(
      await prisma.placement.count({
        where: {
          org_id: orgId,
          employee_id: replayEmployee.id,
          start_date: new Date("2026-02-01T00:00:00.000Z"),
        },
      }),
      1,
    );

    const conflict = await invoke(
      createPlacement as Handler,
      makeRequest("POST", "/placements", {
        token: adminToken,
        idempotencyKey: replayKey,
        body: placementBody({
          employee: replayEmployee,
          supervisor: setup.supervisor,
          project: setup.project,
          jobRole: setup.jobRole,
        }, { startDate: "2026-05-01" }),
      }),
    );
    assert.equal(conflict.response.status, 409);
    assertValid(validators.error, conflict.body, "idempotency conflict");
    assert.equal(conflict.body.error?.code, "IDEMPOTENCY_CONFLICT");

    const missingKey = await invoke(
      createPlacement as Handler,
      makeRequest("POST", "/placements", {
        token: adminToken,
        body: placementBody({
          employee: replayEmployee,
          supervisor: setup.supervisor,
          project: setup.project,
          jobRole: setup.jobRole,
        }),
      }),
    );
    assert.equal(missingKey.response.status, 400);
    assert.equal(missingKey.body.error?.code, "VALIDATION_FAILED");

    const auditCount = await prisma.security_audit_log.count({
      where: {
        org_id: orgId,
        action: "placement.create",
        entity_id: createdDto.id,
        result: "ALLOW",
      },
    });
    assert.equal(auditCount, 1);
  });
});

test("T21 updatePlacement covers roles, end dates, version conflict, validation and replay", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = new Map<TestRole, string>();
    for (const role of ROLES) {
      const user = await createUser(prisma, orgId, role);
      tokens.set(role, await loginUser(user));
    }
    const setup = await seedWorkSetup(prisma, orgId);
    const adminToken = tokens.get("ADMIN")!;
    const placement = await createPlacementAs(
      adminToken,
      placementBody(setup, {
        startDate: "2026-01-01",
        endDate: "2026-01-31",
      }),
    );

    const forbidden = await invoke(
      updatePlacement as Handler,
      makeRequest("PATCH", `/placements/${placement.id}`, {
        token: tokens.get("SUPERVISOR")!,
        idempotencyKey: randomUUID(),
        body: placementUpdateBody(placement, { endReason: "No permission" }),
      }),
      { id: placement.id },
    );
    assert.equal(forbidden.response.status, 403);
    assertValid(validators.error, forbidden.body, "update forbidden");
    assert.equal(forbidden.body.error?.code, "FORBIDDEN");

    let currentVersion = placement.version;
    for (const role of ROLES) {
      const result = await invoke(
        updatePlacement as Handler,
        makeRequest("PATCH", `/placements/${placement.id}`, {
          token: tokens.get(role)!,
          idempotencyKey: randomUUID(),
          body: placementUpdateBody(placement, {
            version: currentVersion,
            endReason: `Updated by ${role}`,
          }),
        }),
        { id: placement.id },
      );
      if (role === "SUPER_ADMIN" || role === "ADMIN") {
        assert.equal(
          result.response.status,
          200,
          `${role}: ${JSON.stringify(result.body)}`,
        );
        assertValid(
          validators.success.updatePlacement,
          result.body,
          `updatePlacement ${role}`,
        );
        const updated = (result.body as { data: PlacementDto }).data;
        assert.equal(updated.endReason, `Updated by ${role}`);
        assert.equal(updated.version, currentVersion + 1);
        currentVersion = updated.version;
      } else {
        assert.equal(result.response.status, 403, `${role} forbidden`);
      }
    }

    const updatedRow = await prisma.placement.findUniqueOrThrow({
      where: { id: placement.id },
    });
    assert.equal(updatedRow.version, currentVersion);

    const updateKey = randomUUID();
    const updatePayload = placementUpdateBody(placement, {
      version: currentVersion,
      startDate: "2026-01-05",
      endDate: "2026-02-15",
      endReason: "Transferred to longer range",
      billRatePaise: 70000,
      weeklyOffDays: [7],
    });
    const updated = await invoke(
      updatePlacement as Handler,
      makeRequest("PATCH", `/placements/${placement.id}`, {
        token: adminToken,
        idempotencyKey: updateKey,
        body: updatePayload,
      }),
      { id: placement.id },
    );
    assert.equal(updated.response.status, 200, JSON.stringify(updated.body));
    assertValid(validators.success.updatePlacement, updated.body, "update placement");
    const updatedDto = (updated.body as { data: PlacementDto }).data;
    assert.equal(updatedDto.startDate, "2026-01-05");
    assert.equal(updatedDto.endDate, "2026-02-15");
    assert.equal(updatedDto.endReason, "Transferred to longer range");
    assert.equal(updatedDto.billRatePaise, 70000);
    assert.deepEqual(updatedDto.weeklyOffDays, [7]);
    assert.equal(updatedDto.version, currentVersion + 1);

    const replayed = await invoke(
      updatePlacement as Handler,
      makeRequest("PATCH", `/placements/${placement.id}`, {
        token: adminToken,
        idempotencyKey: updateKey,
        body: updatePayload,
      }),
      { id: placement.id },
    );
    assert.equal(replayed.response.status, 200);
    assert.deepEqual(replayed.body, updated.body);
    const afterReplay = await prisma.placement.findUniqueOrThrow({
      where: { id: placement.id },
    });
    assert.equal(afterReplay.version, updatedDto.version);

    const conflict = await invoke(
      updatePlacement as Handler,
      makeRequest("PATCH", `/placements/${placement.id}`, {
        token: adminToken,
        idempotencyKey: updateKey,
        body: placementUpdateBody(placement, {
          version: updatedDto.version,
          endReason: "Different body",
        }),
      }),
      { id: placement.id },
    );
    assert.equal(conflict.response.status, 409);
    assert.equal(conflict.body.error?.code, "IDEMPOTENCY_CONFLICT");

    const stale = await invoke(
      updatePlacement as Handler,
      makeRequest("PATCH", `/placements/${placement.id}`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: placementUpdateBody(placement, {
          version: updatedDto.version - 1,
          endReason: "Stale update",
        }),
      }),
      { id: placement.id },
    );
    assert.equal(stale.response.status, 412);
    assertValid(validators.error, stale.body, "stale version");
    assert.equal(stale.body.error?.code, "VERSION_CONFLICT");
    assert.equal(
      stale.body.error?.details?.currentVersion,
      updatedDto.version,
    );

    const badId = await invoke(
      updatePlacement as Handler,
      makeRequest("PATCH", "/placements/not-a-uuid", {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: placementUpdateBody(placement, { version: updatedDto.version }),
      }),
      { id: "not-a-uuid" },
    );
    assert.equal(badId.response.status, 400);
    assert.equal(badId.body.error?.code, "VALIDATION_FAILED");

    const badEndDate = await invoke(
      updatePlacement as Handler,
      makeRequest("PATCH", `/placements/${placement.id}`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: placementUpdateBody(placement, {
          version: updatedDto.version,
          startDate: "2026-05-01",
          endDate: "2026-04-01",
        }),
      }),
      { id: placement.id },
    );
    assert.equal(badEndDate.response.status, 400);
    assertValid(validators.error, badEndDate.body, "bad end date");
    assert.ok(
      badEndDate.body.error?.fields?.some((f) => f.path === "endDate"),
    );

    const auditCount = await prisma.security_audit_log.count({
      where: {
        org_id: orgId,
        action: "placement.update",
        entity_id: placement.id,
        result: "ALLOW",
      },
    });
    assert.ok(auditCount >= 3, `expected update audits, got ${auditCount}`);
  });
});

test("T21 listHolidays covers all roles, pagination, validation and org scope", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = new Map<TestRole, string>();
    for (const role of ROLES) {
      const user = await createUser(prisma, orgId, role);
      tokens.set(role, await loginUser(user));
    }
    const adminToken = tokens.get("ADMIN")!;
    const first = await createHolidayAs(adminToken, holidayBody({ date: "2026-03-01" }));
    const second = await createHolidayAs(adminToken, holidayBody({ date: "2026-03-02" }));
    await createHolidayAs(adminToken, holidayBody({ date: "2026-03-03" }));

    for (const role of ROLES) {
      const listed = await invoke(
        listHolidays as Handler,
        makeRequest("GET", "/holidays", { token: tokens.get(role)! }),
      );
      assert.equal(
        listed.response.status,
        200,
        `${role}: ${JSON.stringify(listed.body)}`,
      );
      assertValid(
        validators.success.listHolidays,
        listed.body,
        `listHolidays ${role}`,
      );
    }

    const unauthenticated = await invoke(
      listHolidays as Handler,
      makeRequest("GET", "/holidays"),
    );
    assert.equal(unauthenticated.response.status, 401);

    const all = await invoke(
      listHolidays as Handler,
      makeRequest("GET", "/holidays", { token: adminToken }),
    );
    assert.equal(all.response.status, 200);
    const allRows = (all.body as { data: HolidayDto[] }).data;
    assert.equal(allRows.length, 3);
    assert.equal(allRows.some((h) => h.id === first.id), true);
    assert.equal(allRows.some((h) => h.id === second.id), true);

    const seen: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 10; page += 1) {
      const query = cursor
        ? `/holidays?limit=1&cursor=${encodeURIComponent(cursor)}`
        : "/holidays?limit=1";
      const listed = await invoke(
        listHolidays as Handler,
        makeRequest("GET", query, { token: tokens.get("VIEWER")! }),
      );
      assert.equal(listed.response.status, 200, JSON.stringify(listed.body));
      assertValid(validators.success.listHolidays, listed.body, "holiday page");
      const rows = (listed.body as { data: HolidayDto[] }).data;
      assert.equal(rows.length, 1);
      seen.push(rows[0]!.id);
      if (!listed.body.meta?.hasMore) break;
      cursor = listed.body.meta.nextCursor;
    }
    assert.equal(seen.length, 3);
    assert.equal(new Set(seen).size, 3);

    for (const query of [
      "/holidays?limit=0",
      "/holidays?limit=500",
      "/holidays?cursor=bad-cursor",
    ]) {
      const invalid = await invoke(
        listHolidays as Handler,
        makeRequest("GET", query, { token: adminToken }),
      );
      assert.equal(invalid.response.status, 400, query);
      assertValid(validators.error, invalid.body, `invalid ${query}`);
      assert.equal(invalid.body.error?.code, "VALIDATION_FAILED");
    }

    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T21 Other Holidays ${otherOrgId}` },
    });
    const otherAdmin = await createUser(prisma, otherOrgId, "ADMIN");
    const otherToken = await loginUser(otherAdmin);
    const otherList = await invoke(
      listHolidays as Handler,
      makeRequest("GET", "/holidays", { token: otherToken }),
    );
    assert.equal(otherList.response.status, 200);
    assert.deepEqual((otherList.body as { data: HolidayDto[] }).data, []);
  });
});

test("T21 createHoliday covers roles, validation, duplicates, project scope and replay", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = new Map<TestRole, string>();
    for (const role of ROLES) {
      const user = await createUser(prisma, orgId, role);
      tokens.set(role, await loginUser(user));
    }
    const adminToken = tokens.get("ADMIN")!;
    const setup = await seedWorkSetup(prisma, orgId);

    let dayIndex = 1;
    for (const role of ROLES) {
      const result = await invoke(
        createHoliday as Handler,
        makeRequest("POST", "/holidays", {
          token: tokens.get(role)!,
          idempotencyKey: randomUUID(),
          body: holidayBody({
            date: `2026-04-${String(dayIndex).padStart(2, "0")}`,
          }),
        }),
      );
      dayIndex += 1;
      if (role === "SUPER_ADMIN" || role === "ADMIN") {
        assert.equal(
          result.response.status,
          200,
          `${role}: ${JSON.stringify(result.body)}`,
        );
        assertValid(
          validators.success.createHoliday,
          result.body,
          `createHoliday ${role}`,
        );
      } else {
        assert.equal(result.response.status, 403, `${role} forbidden`);
        assertValid(validators.error, result.body, "createHoliday forbidden");
        assert.equal(result.body.error?.code, "FORBIDDEN");
      }
    }

    const orgWide = await createHolidayAs(
      adminToken,
      holidayBody({
        date: "2026-05-01",
        name: "Labour Day",
        paid: true,
        billable: true,
      }),
    );
    assert.equal(orgWide.projectId, undefined);
    assert.equal(orgWide.date, "2026-05-01");
    assert.equal(orgWide.paid, true);
    assert.equal(orgWide.billable, true);

    const projectHoliday = await createHolidayAs(
      adminToken,
      holidayBody({
        projectId: setup.project.id,
        date: "2026-05-01",
        name: "Project Day",
        paid: false,
        billable: true,
      }),
    );
    assert.equal(projectHoliday.projectId, setup.project.id);
    assert.equal(projectHoliday.paid, false);
    assert.equal(projectHoliday.billable, true);

    const stored = await prisma.holiday.findUniqueOrThrow({
      where: { id: projectHoliday.id },
    });
    assert.equal(stored.org_id, orgId);
    assert.equal(stored.project_id, setup.project.id);
    assert.equal(stored.holiday_date.toISOString().slice(0, 10), "2026-05-01");
    assert.equal(stored.paid, false);
    assert.equal(stored.billable, true);

    const duplicateProject = await invoke(
      createHoliday as Handler,
      makeRequest("POST", "/holidays", {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: holidayBody({
          projectId: setup.project.id,
          date: "2026-05-01",
          name: "Duplicate",
        }),
      }),
    );
    assert.equal(duplicateProject.response.status, 409);
    assertValid(validators.error, duplicateProject.body, "duplicate holiday");
    assert.equal(duplicateProject.body.error?.code, "DUPLICATE");

    const duplicateOrgWide = await invoke(
      createHoliday as Handler,
      makeRequest("POST", "/holidays", {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: holidayBody({
          date: "2026-05-01",
          name: "Duplicate Org",
        }),
      }),
    );
    assert.equal(duplicateOrgWide.response.status, 409);
    assert.equal(duplicateOrgWide.body.error?.code, "DUPLICATE");

    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T21 Other Holiday Write ${otherOrgId}` },
    });
    const foreignProject = await prisma.project.create({
      data: {
        org_id: otherOrgId,
        kind: "INTERNAL",
        name: `Foreign Holiday Project ${randomUUID()}`,
        status: "ACTIVE",
        start_date: new Date("2026-01-01T00:00:00.000Z"),
      },
    });

    const invalidPayloads: Array<{
      label: string;
      body: Record<string, unknown>;
      field: string;
    }> = [
      {
        label: "missing date",
        body: (() => {
          const body: Record<string, unknown> = holidayBody();
          delete body.date;
          return body;
        })(),
        field: "date",
      },
      {
        label: "missing name",
        body: (() => {
          const body: Record<string, unknown> = holidayBody();
          delete body.name;
          return body;
        })(),
        field: "name",
      },
      {
        label: "missing paid",
        body: (() => {
          const body: Record<string, unknown> = holidayBody();
          delete body.paid;
          return body;
        })(),
        field: "paid",
      },
      {
        label: "missing billable",
        body: (() => {
          const body: Record<string, unknown> = holidayBody();
          delete body.billable;
          return body;
        })(),
        field: "billable",
      },
      {
        label: "bad date",
        body: holidayBody({ date: "2026-02-30" }),
        field: "date",
      },
      {
        label: "empty name",
        body: holidayBody({ name: "   " }),
        field: "name",
      },
      {
        label: "bad paid",
        body: holidayBody({ paid: "yes" }),
        field: "paid",
      },
      {
        label: "bad project uuid",
        body: holidayBody({ projectId: "not-a-uuid" }),
        field: "projectId",
      },
      {
        label: "foreign project",
        body: holidayBody({ projectId: foreignProject.id }),
        field: "projectId",
      },
    ];
    for (const { label, body, field } of invalidPayloads) {
      const invalid = await invoke(
        createHoliday as Handler,
        makeRequest("POST", "/holidays", {
          token: adminToken,
          idempotencyKey: randomUUID(),
          body,
        }),
      );
      assert.equal(
        invalid.response.status,
        400,
        `${label}: ${JSON.stringify(invalid.body)}`,
      );
      assertValid(validators.error, invalid.body, `invalid holiday ${label}`);
      assert.equal(invalid.body.error?.code, "VALIDATION_FAILED", label);
      assert.ok(
        invalid.body.error?.fields?.some((f) => f.path === field),
        `${label}: ${JSON.stringify(invalid.body)}`,
      );
    }

    const replayKey = randomUUID();
    const replayPayload = holidayBody({
      date: "2026-06-15",
      name: "Replay Holiday",
      paid: true,
      billable: false,
    });
    const created = await invoke(
      createHoliday as Handler,
      makeRequest("POST", "/holidays", {
        token: adminToken,
        idempotencyKey: replayKey,
        body: replayPayload,
      }),
    );
    assert.equal(created.response.status, 200, JSON.stringify(created.body));
    assertValid(validators.success.createHoliday, created.body, "holiday replay");

    const replayed = await invoke(
      createHoliday as Handler,
      makeRequest("POST", "/holidays", {
        token: adminToken,
        idempotencyKey: replayKey,
        body: replayPayload,
      }),
    );
    assert.equal(replayed.response.status, 200);
    assert.deepEqual(replayed.body, created.body);
    assert.equal(
      await prisma.holiday.count({
        where: {
          org_id: orgId,
          holiday_date: new Date("2026-06-15T00:00:00.000Z"),
        },
      }),
      1,
    );

    const conflict = await invoke(
      createHoliday as Handler,
      makeRequest("POST", "/holidays", {
        token: adminToken,
        idempotencyKey: replayKey,
        body: holidayBody({
          date: "2026-06-16",
          name: "Different Holiday",
          paid: false,
          billable: true,
        }),
      }),
    );
    assert.equal(conflict.response.status, 409);
    assert.equal(conflict.body.error?.code, "IDEMPOTENCY_CONFLICT");

    const missingKey = await invoke(
      createHoliday as Handler,
      makeRequest("POST", "/holidays", {
        token: adminToken,
        body: holidayBody({ date: "2026-06-17" }),
      }),
    );
    assert.equal(missingKey.response.status, 400);
    assert.equal(missingKey.body.error?.code, "VALIDATION_FAILED");

    const auditCount = await prisma.security_audit_log.count({
      where: {
        org_id: orgId,
        action: "holiday.create",
        result: "ALLOW",
      },
    });
    assert.ok(auditCount >= 3, `expected holiday audits, got ${auditCount}`);
  });
});
