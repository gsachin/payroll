import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test, { after } from "node:test";

import bcrypt from "bcryptjs";

import type { Prisma } from "../src/generated/prisma-target/client";
import { POST as login } from "../src/app/api/mobile/v1/auth/login/route";
import { POST as logout } from "../src/app/api/mobile/v1/auth/logout/route";
import { GET as getOverview } from "../src/app/api/mobile/v1/overview/route";
import { GET as listActivity } from "../src/app/api/mobile/v1/activity/route";
import { POST as commentActivity } from "../src/app/api/mobile/v1/activity/[id]/comments/route";
import { GET as listNotifications } from "../src/app/api/mobile/v1/notifications/route";
import { POST as readNotification } from "../src/app/api/mobile/v1/notifications/[id]/read/route";
import { POST as readAllNotifications } from "../src/app/api/mobile/v1/notifications/read-all/route";
import {
  DELETE as deletePushToken,
  POST as putPushToken,
} from "../src/app/api/mobile/v1/devices/push-token/route";
import {
  buildPushPayload,
  notifyUser,
} from "../src/server/domain/activity/notificationService";
import { istMonthBounds, istToday } from "../src/server/domain/policy/rules";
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

process.env.AUTH_SECRET ??= "t52-test-secret-0123456789abcdef";
process.env.PII_ENCRYPTION_KEY ??= Buffer.alloc(32, 11).toString("base64");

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
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T52 tests",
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
  const name = `erp_t52_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
      data: { id: orgId, name: `T52 Organization ${orgId}` },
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
  options: {
    fullName?: string;
    status?: string;
    joinedOn?: Date;
    exitedOn?: Date | null;
  } = {},
): Promise<TestUser> {
  const id = randomUUID();
  const email = `t52-${id}@example.test`;
  const password = "Password123!";
  const name = options.fullName ?? `T52 ${role}`;
  await prisma.user_account.create({
    data: {
      id,
      org_id: orgId,
      role,
      full_name: name,
      email,
      password_hash: await bcrypt.hash(password, 4),
      status: options.status ?? "ACTIVE",
      joined_on: options.joinedOn ?? new Date("2026-01-01T00:00:00.000Z"),
      exited_on: options.exitedOn ?? null,
    },
  });
  await prisma.$executeRaw`
    INSERT INTO user_scope (user_id, scope_type, scope_id)
    VALUES (${id}::uuid, 'ORG', NULL)
  `;
  return { id, email, password, role, fullName: name };
}

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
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

type LoggedIn = TestUser & { token: string };

async function createTokens(
  prisma: TestPrisma,
  orgId: string,
): Promise<Record<TestRole, LoggedIn>> {
  const entries = await Promise.all(
    ROLES.map(async (role) => {
      const user = await createUser(prisma, orgId, role);
      const token = await loginUser(user);
      return [role, { ...user, token }] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<TestRole, LoggedIn>;
}

async function sessionIdFor(
  prisma: TestPrisma,
  userId: string,
  deviceId: string,
): Promise<string> {
  const session = await prisma.device_session.findFirstOrThrow({
    where: { user_id: userId, device_id: deviceId },
    select: { id: true },
  });
  return session.id;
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
      getOverview: success("/overview", "get"),
      listActivity: success("/activity", "get"),
      commentActivity: success("/activity/{id}/comments", "post"),
      listNotifications: success("/notifications", "get"),
      readNotification: success("/notifications/{id}/read", "post"),
      readAllNotifications: success("/notifications/read-all", "post"),
      putPushToken: success("/devices/push-token", "post"),
      deletePushToken: success("/devices/push-token", "delete"),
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
    "x-forwarded-for": "203.0.113.52",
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
    meta?: { hasMore?: boolean; nextCursor?: string; [key: string]: unknown };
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

type ActivityDto = {
  id: string;
  summary: string;
  entityType: string;
  entityId: string;
  createdAt: string;
};

type NotificationDto = {
  id: string;
  type: string;
  deepLink: string;
  readAt?: string;
};

async function fetchOverview(token?: string, query = "") {
  return invoke(
    getOverview as Handler,
    makeRequest("GET", `/overview${query}`, { token }),
  );
}

async function fetchActivity(
  token: string | undefined,
  query = "",
) {
  return invoke(
    listActivity as Handler,
    makeRequest("GET", `/activity${query}`, { token }),
  );
}

async function postComment(
  token: string | undefined,
  activityId: string,
  body: unknown,
  idempotencyKey?: string,
) {
  return invoke(
    commentActivity as Handler,
    makeRequest("POST", `/activity/${activityId}/comments`, {
      token,
      body,
      idempotencyKey,
    }),
    { id: activityId },
  );
}

async function fetchNotifications(
  token: string | undefined,
  query = "",
) {
  return invoke(
    listNotifications as Handler,
    makeRequest("GET", `/notifications${query}`, { token }),
  );
}

async function markNotificationRead(
  token: string | undefined,
  notificationId: string,
) {
  return invoke(
    readNotification as Handler,
    makeRequest("POST", `/notifications/${notificationId}/read`, { token }),
    { id: notificationId },
  );
}

async function markAllNotificationsRead(token?: string) {
  return invoke(
    readAllNotifications as Handler,
    makeRequest("POST", "/notifications/read-all", { token }),
  );
}

async function registerPushToken(token: string | undefined, body: unknown) {
  return invoke(
    putPushToken as Handler,
    makeRequest("POST", "/devices/push-token", { token, body }),
  );
}

async function unregisterPushToken(token?: string) {
  return invoke(
    deletePushToken as Handler,
    makeRequest("DELETE", "/devices/push-token", { token }),
  );
}

async function seedActivity(
  prisma: TestPrisma,
  input: {
    orgId: string;
    actorId?: string | null;
    summary: string;
    visibility: Record<string, unknown>;
    entityType?: string;
    entityId?: string;
    createdAt?: Date;
  },
) {
  return prisma.activity_event.create({
    data: {
      org_id: input.orgId,
      actor_id: input.actorId ?? null,
      verb: "created",
      entity_type: input.entityType ?? "request",
      entity_id: input.entityId ?? randomUUID(),
      summary: input.summary,
      visibility: input.visibility as Prisma.InputJsonValue,
      ...(input.createdAt ? { created_at: input.createdAt } : {}),
    },
  });
}

async function createProject(
  prisma: TestPrisma,
  orgId: string,
  options: {
    status?: string;
    kind?: "CLIENT" | "INTERNAL";
    clientId?: string | null;
  } = {},
): Promise<{ id: string }> {
  return prisma.project.create({
    data: {
      org_id: orgId,
      kind: options.kind ?? "INTERNAL",
      client_id: options.kind === "CLIENT" ? options.clientId ?? null : null,
      name: `T52 Project ${randomUUID().slice(0, 8)}`,
      status: options.status ?? "ACTIVE",
      start_date: dateOnly("2025-01-01"),
    },
    select: { id: true },
  });
}

async function createClient(
  prisma: TestPrisma,
  orgId: string,
): Promise<{ id: string }> {
  return prisma.client.create({
    data: {
      org_id: orgId,
      name: `T52 Client ${randomUUID().slice(0, 8)}`,
      address_line: "1 Market Street",
      city: "Mumbai",
      state: "Maharashtra",
      state_code: "27",
      pin_code: "400001",
      country: "IN",
    },
    select: { id: true },
  });
}

async function createJobRole(
  prisma: TestPrisma,
  orgId: string,
): Promise<{ id: string }> {
  return prisma.job_role.create({
    data: {
      org_id: orgId,
      code: `T52_${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`,
      name: "T52 Guard",
      bill_rate_paise: BigInt(100000),
      cost_rate_paise: BigInt(70000),
      night_allowance_paise: BigInt(0),
      other_allowance_paise: BigInt(0),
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
    supervisorId?: string | null;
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
      supervisor_id: input.supervisorId ?? null,
      start_date: dateOnly(input.startDate ?? "2025-01-01"),
      weekly_off_days: input.weeklyOffDays ?? [],
    },
  });
}

async function createAttendance(
  prisma: TestPrisma,
  orgId: string,
  input: {
    employeeId: string;
    placementId: string;
    markedById: string;
    workDate: string;
    status: string;
  },
) {
  return prisma.attendance_day.create({
    data: {
      org_id: orgId,
      employee_id: input.employeeId,
      placement_id: input.placementId,
      work_date: dateOnly(input.workDate),
      shift_no: 1,
      is_night_shift: false,
      status: input.status,
      cost_rate_paise: BigInt(70000),
      bill_rate_paise: BigInt(100000),
      night_allowance_paise: BigInt(0),
      other_allowance_paise: BigInt(0),
      marked_by_id: input.markedById,
      mark_source: "WEB",
      version: 1,
    },
  });
}

async function createInvoice(
  prisma: TestPrisma,
  input: {
    orgId: string;
    clientId: string;
    projectId: string;
    status: string;
    totalPaise: bigint;
    issuedOn: string;
    monthStart: string;
    monthEnd: string;
    line?: {
      employeeId: string;
      placementId: string;
      markedById: string;
      workDate: string;
      shiftNo: number;
    };
  },
) {
  return prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.create({
      data: {
        org_id: input.orgId,
        client_id: input.clientId,
        project_id: input.projectId,
        kind: "SUPPLEMENTARY",
        period_start: dateOnly(input.monthStart),
        period_end: dateOnly(input.monthEnd),
        invoice_number: `T52-${randomUUID()}`,
        status: input.status,
        supplier_snapshot: {},
        customer_snapshot: {},
        place_of_supply: "27",
        sac_code: "998519",
        subtotal_paise: input.totalPaise,
        cgst_paise: BigInt(0),
        sgst_paise: BigInt(0),
        igst_paise: BigInt(0),
        total_paise: input.totalPaise,
        issued_on: dateOnly(input.issuedOn),
        due_date: dateOnly(input.issuedOn),
        policy_snapshot: {},
      },
    });
    if (input.status !== "VOID" && input.line) {
      const day = await tx.attendance_day.create({
        data: {
          org_id: input.orgId,
          employee_id: input.line.employeeId,
          placement_id: input.line.placementId,
          work_date: dateOnly(input.line.workDate),
          shift_no: input.line.shiftNo,
          is_night_shift: false,
          status: "PRESENT",
          cost_rate_paise: input.totalPaise,
          bill_rate_paise: input.totalPaise,
          night_allowance_paise: BigInt(0),
          other_allowance_paise: BigInt(0),
          marked_by_id: input.line.markedById,
          mark_source: "WEB",
          version: 1,
        },
      });
      await tx.invoice_line.create({
        data: {
          invoice_id: invoice.id,
          kind: "ATTENDANCE",
          attendance_day_id: day.id,
          day_fraction: "1.00",
          bill_rate_paise: input.totalPaise,
          allowance_paise: BigInt(0),
          line_total_paise: input.totalPaise,
        },
      });
    }
    return invoice;
  });
}

async function createRequest(
  prisma: TestPrisma,
  input: {
    orgId: string;
    requesterId: string;
    subjectId: string;
    status: string;
    summary: string;
  },
) {
  return prisma.request.create({
    data: {
      org_id: input.orgId,
      type: "LEAVE",
      requester_id: input.requesterId,
      subject_employee_id: input.subjectId,
      status: input.status,
      summary: input.summary,
    },
  });
}

// ---------------------------------------------------------------------------
// T52-01 … T52-06
// ---------------------------------------------------------------------------

test("T52-01 push payload carries type and deep link only; notifications expose no amount or personal data", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const user = await createUser(prisma, orgId, "EMPLOYEE", {
      fullName: "Sensitive Person Name",
    });
    await prisma.user_account.update({
      where: { id: user.id },
      data: {
        mobile: "9876543210",
        bank_last4: "4321",
        id_last4: "8765",
      },
    });
    const token = await loginUser(user);
    const sensitiveEntityId = randomUUID();
    const deepLink = `/requests/${sensitiveEntityId}`;

    assert.deepEqual(
      buildPushPayload("REQUEST_DECIDED", deepLink),
      { type: "REQUEST_DECIDED", deepLink },
    );

    const notification = await notifyUser(prisma, {
      orgId,
      userId: user.id,
      type: "REQUEST_DECIDED",
      deepLink,
    });

    const pushRows = await prisma.outbox_event.findMany({
      where: { org_id: orgId, event_type: "notification.push" },
      orderBy: { available_at: "asc" },
    });
    assert.equal(pushRows.length, 1, "one push outbox row is written");
    const pushRow = pushRows[0]!;
    assert.equal(pushRow.aggregate_id, notification.id);
    const payload = pushRow.payload as Record<string, unknown>;
    assert.deepEqual(Object.keys(payload).sort(), ["deepLink", "type"]);
    assert.equal(payload.type, "REQUEST_DECIDED");
    assert.equal(payload.deepLink, deepLink);
    const serializedPayload = JSON.stringify(payload).toLowerCase();
    for (const forbidden of [
      "amount",
      "paise",
      "salary",
      "bank",
      "9876543210",
      "sensitive person name",
      "4321",
      "8765",
    ]) {
      assert.equal(
        serializedPayload.includes(forbidden),
        false,
        `push payload must not contain ${forbidden}`,
      );
    }

    await prisma.notification.create({
      data: {
        user_id: user.id,
        type: "REQUEST_DECIDED",
        deep_link: deepLink,
      },
    });

    const listed = await fetchNotifications(token);
    assert.equal(listed.response.status, 200, JSON.stringify(listed.body));
    assertValid(
      validators.success.listNotifications,
      listed.body,
      "listNotifications T52-01",
    );
    const rows = listed.body.data as NotificationDto[];
    assert.equal(rows.length, 2);
    for (const row of rows) {
      assert.deepEqual(
        Object.keys(row).sort(),
        ["deepLink", "id", "type"],
        "notification DTO has only contract fields before read",
      );
      const serialized = JSON.stringify(row).toLowerCase();
      for (const forbidden of [
        "amount",
        "paise",
        "salary",
        "bank",
        "9876543210",
        "sensitive person name",
        "4321",
        "8765",
      ]) {
        assert.equal(serialized.includes(forbidden), false);
      }
    }
  });
});

test("T52-02 user sees only in-scope activity", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const superAdmin = await createUser(prisma, orgId, "SUPER_ADMIN");
    const viewer = await createUser(prisma, orgId, "VIEWER");
    const supervisorA = await createUser(prisma, orgId, "SUPERVISOR");
    const supervisorB = await createUser(prisma, orgId, "SUPERVISOR");
    const employeeA = await createUser(prisma, orgId, "EMPLOYEE");
    const employeeB = await createUser(prisma, orgId, "EMPLOYEE");
    const [adminToken, superAdminToken, viewerToken, supervisorAToken, supervisorBToken, employeeAToken, employeeBToken] =
      await Promise.all([
        loginUser(admin),
        loginUser(superAdmin),
        loginUser(viewer),
        loginUser(supervisorA),
        loginUser(supervisorB),
        loginUser(employeeA),
        loginUser(employeeB),
      ]);

    const role = await createJobRole(prisma, orgId);
    const projectA = await createProject(prisma, orgId, { status: "ACTIVE" });
    const projectB = await createProject(prisma, orgId, { status: "ACTIVE" });
    await createPlacement(prisma, orgId, {
      employeeId: employeeA.id,
      projectId: projectA.id,
      jobRoleId: role.id,
      supervisorId: supervisorA.id,
    });
    await createPlacement(prisma, orgId, {
      employeeId: employeeB.id,
      projectId: projectB.id,
      jobRoleId: role.id,
      supervisorId: supervisorB.id,
    });

    const orgEvent = await seedActivity(prisma, {
      orgId,
      actorId: admin.id,
      summary: "Org wide announcement",
      visibility: {},
    });
    const projectAEvent = await seedActivity(prisma, {
      orgId,
      actorId: admin.id,
      summary: "Project A activity",
      visibility: { scope: "PROJECT", projectIds: [projectA.id] },
    });
    const projectBEvent = await seedActivity(prisma, {
      orgId,
      actorId: admin.id,
      summary: "Project B activity",
      visibility: { scope: "PROJECT", projectIds: [projectB.id] },
    });
    const selfAEvent = await seedActivity(prisma, {
      orgId,
      actorId: admin.id,
      summary: "Employee A private activity",
      visibility: { scope: "SELF", userIds: [employeeA.id] },
    });
    const teamAEvent = await seedActivity(prisma, {
      orgId,
      actorId: admin.id,
      summary: "Team A activity",
      visibility: { scope: "TEAM", userIds: [employeeA.id] },
    });
    const adminOnlyEvent = await seedActivity(prisma, {
      orgId,
      actorId: admin.id,
      summary: "Admin only activity",
      visibility: { roles: ["ADMIN"] },
    });

    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T52 Other ${otherOrgId}` },
    });
    const otherAdmin = await createUser(prisma, otherOrgId, "ADMIN");
    await seedActivity(prisma, {
      orgId: otherOrgId,
      actorId: otherAdmin.id,
      summary: "Other organisation activity",
      visibility: {},
    });

    async function visibleIds(token: string): Promise<string[]> {
      const result = await fetchActivity(token, "?limit=200");
      assert.equal(result.response.status, 200, JSON.stringify(result.body));
      assertValid(
        validators.success.listActivity,
        result.body,
        "listActivity scope",
      );
      return (result.body.data as ActivityDto[]).map((row) => row.id).sort();
    }

    assert.deepEqual(
      await visibleIds(adminToken),
      [
        adminOnlyEvent.id,
        orgEvent.id,
        projectAEvent.id,
        projectBEvent.id,
        selfAEvent.id,
        teamAEvent.id,
      ].sort(),
      "Admin sees all activity in its organisation only",
    );
    assert.deepEqual(
      await visibleIds(superAdminToken),
      [
        adminOnlyEvent.id,
        orgEvent.id,
        projectAEvent.id,
        projectBEvent.id,
        selfAEvent.id,
        teamAEvent.id,
      ].sort(),
      "Super Admin sees all activity in its organisation only",
    );
    assert.deepEqual(
      await visibleIds(viewerToken),
      [
        orgEvent.id,
        projectAEvent.id,
        projectBEvent.id,
        selfAEvent.id,
        teamAEvent.id,
      ].sort(),
      "Viewer is org read-only and does not see Admin-only rows",
    );
    assert.deepEqual(
      await visibleIds(employeeAToken),
      [orgEvent.id, projectAEvent.id, selfAEvent.id, teamAEvent.id].sort(),
      "Employee A sees only org, own project, self and team activity",
    );
    assert.deepEqual(
      await visibleIds(employeeBToken),
      [orgEvent.id, projectBEvent.id].sort(),
      "Employee B sees only org and own project activity",
    );
    assert.deepEqual(
      await visibleIds(supervisorAToken),
      [orgEvent.id, projectAEvent.id, teamAEvent.id].sort(),
      "Supervisor A sees only org, supervised project and team activity",
    );
    assert.deepEqual(
      await visibleIds(supervisorBToken),
      [orgEvent.id, projectBEvent.id].sort(),
      "Supervisor B sees only org and own supervised project activity",
    );

    const idempotencyKey = randomUUID();
    const inScopeComment = await postComment(
      employeeBToken,
      projectBEvent.id,
      { body: "In scope comment" },
      idempotencyKey,
    );
    assert.equal(
      inScopeComment.response.status,
      200,
      JSON.stringify(inScopeComment.body),
    );
    assertValid(
      validators.success.commentActivity,
      inScopeComment.body,
      "commentActivity in scope",
    );

    const outOfScopeComment = await postComment(
      employeeBToken,
      projectAEvent.id,
      { body: "Out of scope comment" },
      randomUUID(),
    );
    assert.equal(
      outOfScopeComment.response.status,
      404,
      JSON.stringify(outOfScopeComment.body),
    );
    assertValid(
      validators.error,
      outOfScopeComment.body,
      "commentActivity out of scope",
    );
    assert.equal(
      await prisma.activity_comment.count({
        where: { activity_id: projectAEvent.id },
      }),
      0,
      "out-of-scope comment is not stored",
    );

    const teamComment = await postComment(
      supervisorAToken,
      teamAEvent.id,
      { body: "Supervisor comment" },
      randomUUID(),
    );
    assert.equal(
      teamComment.response.status,
      200,
      JSON.stringify(teamComment.body),
    );

    const otherOrgEvent = await prisma.activity_event.findFirstOrThrow({
      where: { org_id: otherOrgId },
      select: { id: true },
    });
    const crossOrgComment = await postComment(
      adminToken,
      otherOrgEvent.id,
      { body: "Cross org comment" },
      randomUUID(),
    );
    assert.equal(
      crossOrgComment.response.status,
      404,
      JSON.stringify(crossOrgComment.body),
    );
  });
});

test("T52-03 getOverview returns org-scoped IST today counts, role rules and validation", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    const today = istToday(new Date());
    const todayDate = dateOnly(today);
    const month = today.slice(0, 7);
    const bounds = istMonthBounds(month);

    const activeEmployee = await createUser(prisma, orgId, "EMPLOYEE");
    const activeEmployee2 = await createUser(prisma, orgId, "EMPLOYEE");
    await createUser(prisma, orgId, "EMPLOYEE", { status: "INACTIVE" });
    await createUser(prisma, orgId, "EMPLOYEE", {
      exitedOn: new Date(dateOnly(today).getTime() - 86_400_000),
    });
    await createUser(prisma, orgId, "EMPLOYEE", {
      joinedOn: new Date(dateOnly(today).getTime() + 86_400_000),
    });

    const role = await createJobRole(prisma, orgId);
    const projectA = await createProject(prisma, orgId, { status: "ACTIVE" });
    const projectB = await createProject(prisma, orgId, { status: "ACTIVE" });
    await createProject(prisma, orgId, { status: "PLANNING" });
    await createProject(prisma, orgId, { status: "COMPLETED" });

    const placement = await createPlacement(prisma, orgId, {
      employeeId: tokens.EMPLOYEE.id,
      projectId: projectA.id,
      jobRoleId: role.id,
    });
    const placement2 = await createPlacement(prisma, orgId, {
      employeeId: activeEmployee.id,
      projectId: projectB.id,
      jobRoleId: role.id,
    });
    await createPlacement(prisma, orgId, {
      employeeId: activeEmployee2.id,
      projectId: projectA.id,
      jobRoleId: role.id,
    });

    await createAttendance(prisma, orgId, {
      employeeId: tokens.EMPLOYEE.id,
      placementId: placement.id,
      markedById: tokens.ADMIN.id,
      workDate: today,
      status: "PRESENT",
    });
    await createAttendance(prisma, orgId, {
      employeeId: activeEmployee.id,
      placementId: placement2.id,
      markedById: tokens.ADMIN.id,
      workDate: today,
      status: "WFH",
    });

    const client = await createClient(prisma, orgId);
    await createInvoice(prisma, {
      orgId,
      clientId: client.id,
      projectId: projectA.id,
      status: "GENERATED",
      totalPaise: BigInt(100000),
      issuedOn: today,
      monthStart: bounds.startDate,
      monthEnd: bounds.endDate,
      line: {
        employeeId: tokens.EMPLOYEE.id,
        placementId: placement.id,
        markedById: tokens.ADMIN.id,
        workDate: "2025-02-01",
        shiftNo: 1,
      },
    });
    await createInvoice(prisma, {
      orgId,
      clientId: client.id,
      projectId: projectB.id,
      status: "PARTIALLY_PAID",
      totalPaise: BigInt(50000),
      issuedOn: bounds.startDate,
      monthStart: bounds.startDate,
      monthEnd: bounds.endDate,
      line: {
        employeeId: tokens.EMPLOYEE.id,
        placementId: placement.id,
        markedById: tokens.ADMIN.id,
        workDate: "2025-02-02",
        shiftNo: 1,
      },
    });
    await createInvoice(prisma, {
      orgId,
      clientId: client.id,
      projectId: projectA.id,
      status: "VOID",
      totalPaise: BigInt(70000),
      issuedOn: today,
      monthStart: bounds.startDate,
      monthEnd: bounds.endDate,
    });
    const previousMonthDate = new Date(
      Date.UTC(
        Number(today.slice(0, 4)),
        Number(today.slice(5, 7)) - 2,
        15,
      ),
    )
      .toISOString()
      .slice(0, 10);
    await createInvoice(prisma, {
      orgId,
      clientId: client.id,
      projectId: projectB.id,
      status: "PAID",
      totalPaise: BigInt(90000),
      issuedOn: previousMonthDate,
      monthStart: bounds.startDate,
      monthEnd: bounds.endDate,
      line: {
        employeeId: tokens.EMPLOYEE.id,
        placementId: placement.id,
        markedById: tokens.ADMIN.id,
        workDate: "2025-02-03",
        shiftNo: 1,
      },
    });

    await createRequest(prisma, {
      orgId,
      requesterId: tokens.EMPLOYEE.id,
      subjectId: tokens.EMPLOYEE.id,
      status: "WAITING",
      summary: "Waiting one",
    });
    await createRequest(prisma, {
      orgId,
      requesterId: tokens.EMPLOYEE.id,
      subjectId: tokens.EMPLOYEE.id,
      status: "WAITING",
      summary: "Waiting two",
    });
    await createRequest(prisma, {
      orgId,
      requesterId: tokens.EMPLOYEE.id,
      subjectId: tokens.EMPLOYEE.id,
      status: "APPROVED",
      summary: "Approved",
    });

    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T52 Other ${otherOrgId}` },
    });
    const otherProject = await createProject(prisma, otherOrgId, {
      status: "ACTIVE",
    });
    const otherClient = await createClient(prisma, otherOrgId);
    const otherUser = await createUser(prisma, otherOrgId, "EMPLOYEE");
    const otherRole = await createJobRole(prisma, otherOrgId);
    const otherPlacement = await createPlacement(prisma, otherOrgId, {
      employeeId: otherUser.id,
      projectId: otherProject.id,
      jobRoleId: otherRole.id,
    });
    await createInvoice(prisma, {
      orgId: otherOrgId,
      clientId: otherClient.id,
      projectId: otherProject.id,
      status: "GENERATED",
      totalPaise: BigInt(80000),
      issuedOn: today,
      monthStart: bounds.startDate,
      monthEnd: bounds.endDate,
      line: {
        employeeId: otherUser.id,
        placementId: otherPlacement.id,
        markedById: otherUser.id,
        workDate: "2025-02-04",
        shiftNo: 1,
      },
    });
    await createRequest(prisma, {
      orgId: otherOrgId,
      requesterId: otherUser.id,
      subjectId: otherUser.id,
      status: "WAITING",
      summary: "Other waiting",
    });
    void todayDate;

    for (const roleName of ["SUPER_ADMIN", "ADMIN", "VIEWER"] as const) {
      const result = await fetchOverview(tokens[roleName].token);
      assert.equal(
        result.response.status,
        200,
        `${roleName} overview: ${JSON.stringify(result.body)}`,
      );
      assertValid(
        validators.success.getOverview,
        result.body,
        `getOverview ${roleName}`,
      );
      const data = result.body.data as {
        date: string;
        headcount: number;
        presentToday: number;
        unmarkedToday: number;
        activeProjects: number;
        invoicedThisMonthPaise: number;
        waitingRequests: number;
      };
      assert.equal(data.date, today);
      assert.equal(data.headcount, 3, "three active joined employees");
      assert.equal(data.presentToday, 2, "PRESENT and WFH count as present");
      assert.equal(data.unmarkedToday, 1, "one active placement is unmarked");
      assert.equal(data.activeProjects, 2, "two ACTIVE projects in the org");
      assert.equal(
        data.invoicedThisMonthPaise,
        150000,
        "GENERATED/PARTIALLY_PAID current-month invoices summed; VOID and other months excluded",
      );
      assert.equal(data.waitingRequests, 2, "two WAITING requests in the org");
      assert.equal(typeof result.body.meta?.serverTime, "string");
      assert.equal(typeof result.body.meta?.policyVersion, "string");
    }

    for (const roleName of ["SUPERVISOR", "EMPLOYEE"] as const) {
      const denied = await fetchOverview(tokens[roleName].token);
      assert.equal(
        denied.response.status,
        403,
        `getOverview denies ${roleName}: ${JSON.stringify(denied.body)}`,
      );
      assertValid(
        validators.error,
        denied.body,
        `getOverview denied ${roleName}`,
      );
      assert.equal(denied.body.error?.code, "FORBIDDEN");
    }

    const anonymous = await fetchOverview(undefined);
    assert.equal(anonymous.response.status, 401, JSON.stringify(anonymous.body));
    assertValid(validators.error, anonymous.body, "getOverview anonymous");

    const invalidQuery = await fetchOverview(tokens.ADMIN.token, "?unexpected=1");
    assert.equal(
      invalidQuery.response.status,
      400,
      JSON.stringify(invalidQuery.body),
    );
    assertValid(
      validators.error,
      invalidQuery.body,
      "getOverview invalid query",
    );
  });
});

test("T52-04 listActivity and commentActivity cover all roles, pagination, validation, scope and replay", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    const events = [];
    for (let index = 0; index < 3; index += 1) {
      events.push(
        await seedActivity(prisma, {
          orgId,
          actorId: tokens.ADMIN.id,
          summary: `Paged activity ${index}`,
          visibility: {},
          createdAt: new Date(Date.UTC(2026, 0, index + 1, 10, 0, 0)),
        }),
      );
    }

    for (const roleName of ROLES) {
      const listed = await fetchActivity(tokens[roleName].token);
      assert.equal(
        listed.response.status,
        200,
        `listActivity ${roleName}: ${JSON.stringify(listed.body)}`,
      );
      assertValid(
        validators.success.listActivity,
        listed.body,
        `listActivity ${roleName}`,
      );
      const rows = listed.body.data as ActivityDto[];
      assert.equal(rows.length, 3);
      assert.deepEqual(
        rows.map((row) => row.id),
        [...events].reverse().map((event) => event.id),
        "listActivity is newest first",
      );
      assert.deepEqual(
        Object.keys(rows[0]!).sort(),
        ["createdAt", "entityId", "entityType", "id", "summary"],
      );
    }

    const firstPage = await fetchActivity(tokens.ADMIN.token, "?limit=2");
    assert.equal(firstPage.response.status, 200, JSON.stringify(firstPage.body));
    assertValid(
      validators.success.listActivity,
      firstPage.body,
      "listActivity page 1",
    );
    assert.equal((firstPage.body.data as ActivityDto[]).length, 2);
    assert.equal(firstPage.body.meta?.hasMore, true);
    assert.equal(typeof firstPage.body.meta?.nextCursor, "string");
    const secondPage = await fetchActivity(
      tokens.ADMIN.token,
      `?limit=2&cursor=${encodeURIComponent(firstPage.body.meta!.nextCursor!)}`,
    );
    assert.equal(
      secondPage.response.status,
      200,
      JSON.stringify(secondPage.body),
    );
    assertValid(
      validators.success.listActivity,
      secondPage.body,
      "listActivity page 2",
    );
    assert.equal(secondPage.body.meta?.hasMore, false);
    assert.equal((secondPage.body.data as ActivityDto[]).length, 1);
    assert.equal(
      new Set([
        ...(firstPage.body.data as ActivityDto[]).map((row) => row.id),
        ...(secondPage.body.data as ActivityDto[]).map((row) => row.id),
      ]).size,
      3,
    );

    for (const roleName of ROLES) {
      const comment = await postComment(
        tokens[roleName].token,
        events[0]!.id,
        { body: `Comment from ${roleName}` },
        randomUUID(),
      );
      assert.equal(
        comment.response.status,
        200,
        `commentActivity ${roleName}: ${JSON.stringify(comment.body)}`,
      );
      assertValid(
        validators.success.commentActivity,
        comment.body,
        `commentActivity ${roleName}`,
      );
      assert.deepEqual(comment.body.data, { ok: true });
    }
    assert.equal(
      await prisma.activity_comment.count({ where: { activity_id: events[0]!.id } }),
      5,
      "each allowed role appends exactly one comment",
    );

    const replayKey = randomUUID();
    const beforeReplay = await prisma.activity_comment.count({
      where: { activity_id: events[1]!.id },
    });
    const firstComment = await postComment(
      tokens.EMPLOYEE.token,
      events[1]!.id,
      { body: "Replay this comment" },
      replayKey,
    );
    assert.equal(
      firstComment.response.status,
      200,
      JSON.stringify(firstComment.body),
    );
    const replay = await postComment(
      tokens.EMPLOYEE.token,
      events[1]!.id,
      { body: "Replay this comment" },
      replayKey,
    );
    assert.equal(replay.response.status, 200, JSON.stringify(replay.body));
    assert.deepEqual(replay.body, firstComment.body, "replay returns stored body");
    assert.equal(
      await prisma.activity_comment.count({ where: { activity_id: events[1]!.id } }),
      beforeReplay + 1,
      "replayed comment is not duplicated",
    );
    const conflict = await postComment(
      tokens.EMPLOYEE.token,
      events[1]!.id,
      { body: "Different body with same key" },
      replayKey,
    );
    assert.equal(
      conflict.response.status,
      409,
      JSON.stringify(conflict.body),
    );
    assertValid(validators.error, conflict.body, "commentActivity conflict");
    assert.equal(conflict.body.error?.code, "IDEMPOTENCY_CONFLICT");

    const missingKey = await postComment(
      tokens.ADMIN.token,
      events[0]!.id,
      { body: "No key" },
    );
    assert.equal(missingKey.response.status, 400, JSON.stringify(missingKey.body));
    assertValid(validators.error, missingKey.body, "comment missing key");

    const invalidBody = await postComment(
      tokens.ADMIN.token,
      events[0]!.id,
      { body: "   " },
      randomUUID(),
    );
    assert.equal(invalidBody.response.status, 400, JSON.stringify(invalidBody.body));
    assert.equal(invalidBody.body.error?.code, "VALIDATION_FAILED");
    assertValid(validators.error, invalidBody.body, "comment invalid body");

    const missingBody = await postComment(
      tokens.ADMIN.token,
      events[0]!.id,
      {},
      randomUUID(),
    );
    assert.equal(missingBody.response.status, 400, JSON.stringify(missingBody.body));

    const badId = await postComment(
      tokens.ADMIN.token,
      "not-a-uuid",
      { body: "Bad id" },
      randomUUID(),
    );
    assert.equal(badId.response.status, 400, JSON.stringify(badId.body));
    assertValid(validators.error, badId.body, "comment bad id");

    const badCursor = await fetchActivity(tokens.ADMIN.token, "?cursor=not-a-cursor");
    assert.equal(badCursor.response.status, 400, JSON.stringify(badCursor.body));
    assert.equal(badCursor.body.error?.code, "VALIDATION_FAILED");
    const badLimit = await fetchActivity(tokens.ADMIN.token, "?limit=0");
    assert.equal(badLimit.response.status, 400, JSON.stringify(badLimit.body));
    const hugeLimit = await fetchActivity(tokens.ADMIN.token, "?limit=201");
    assert.equal(hugeLimit.response.status, 400, JSON.stringify(hugeLimit.body));

    const anonymousList = await fetchActivity(undefined);
    assert.equal(anonymousList.response.status, 401);
    const anonymousComment = await postComment(
      undefined,
      events[0]!.id,
      { body: "Anonymous" },
      randomUUID(),
    );
    assert.equal(anonymousComment.response.status, 401);
  });
});

test("T52-05 listNotifications, readNotification and readAllNotifications cover all roles, self scope, pagination and validation", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    const createdByRole = new Map<TestRole, string[]>();
    for (const roleName of ROLES) {
      const ids: string[] = [];
      for (let index = 0; index < 3; index += 1) {
        const row = await prisma.notification.create({
          data: {
            user_id: tokens[roleName].id,
            type: `ROLE_${roleName}_${index}`,
            deep_link: `/activity?item=${index}`,
            created_at: new Date(Date.UTC(2026, 1, index + 1, 9, 0, 0)),
          },
        });
        ids.push(row.id);
      }
      createdByRole.set(roleName, ids);
    }

    for (const roleName of ROLES) {
      const listed = await fetchNotifications(tokens[roleName].token);
      assert.equal(
        listed.response.status,
        200,
        `listNotifications ${roleName}: ${JSON.stringify(listed.body)}`,
      );
      assertValid(
        validators.success.listNotifications,
        listed.body,
        `listNotifications ${roleName}`,
      );
      const rows = listed.body.data as NotificationDto[];
      assert.equal(rows.length, 3);
      assert.deepEqual(
        rows.map((row) => row.id),
        [...createdByRole.get(roleName)!].reverse(),
      );
      for (const row of rows) {
        assert.equal(row.type.startsWith(`ROLE_${roleName}_`), true);
        assert.deepEqual(Object.keys(row).sort(), ["deepLink", "id", "type"]);
        assert.equal(row.readAt, undefined);
      }
    }

    const adminIds = createdByRole.get("ADMIN")!;
    const firstPage = await fetchNotifications(tokens.ADMIN.token, "?limit=2");
    assert.equal(firstPage.response.status, 200, JSON.stringify(firstPage.body));
    assertValid(
      validators.success.listNotifications,
      firstPage.body,
      "listNotifications page 1",
    );
    assert.equal((firstPage.body.data as NotificationDto[]).length, 2);
    assert.equal(firstPage.body.meta?.hasMore, true);
    assert.equal(typeof firstPage.body.meta?.nextCursor, "string");
    const secondPage = await fetchNotifications(
      tokens.ADMIN.token,
      `?limit=2&cursor=${encodeURIComponent(firstPage.body.meta!.nextCursor!)}`,
    );
    assert.equal(secondPage.response.status, 200, JSON.stringify(secondPage.body));
    assertValid(
      validators.success.listNotifications,
      secondPage.body,
      "listNotifications page 2",
    );
    assert.equal(secondPage.body.meta?.hasMore, false);
    assert.equal((secondPage.body.data as NotificationDto[]).length, 1);
    assert.equal(
      new Set([
        ...(firstPage.body.data as NotificationDto[]).map((row) => row.id),
        ...(secondPage.body.data as NotificationDto[]).map((row) => row.id),
      ]).size,
      3,
    );

    for (const roleName of ROLES) {
      const targetId = createdByRole.get(roleName)![0]!;
      const read = await markNotificationRead(tokens[roleName].token, targetId);
      assert.equal(
        read.response.status,
        200,
        `readNotification ${roleName}: ${JSON.stringify(read.body)}`,
      );
      assertValid(
        validators.success.readNotification,
        read.body,
        `readNotification ${roleName}`,
      );
      assert.deepEqual(read.body.data, { ok: true });
    }

    const adminReadId = adminIds[0]!;
    const firstRead = await prisma.notification.findUniqueOrThrow({
      where: { id: adminReadId },
      select: { read_at: true },
    });
    assert.notEqual(firstRead.read_at, null);
    const repeatRead = await markNotificationRead(tokens.ADMIN.token, adminReadId);
    assert.equal(repeatRead.response.status, 200, JSON.stringify(repeatRead.body));
    const secondRead = await prisma.notification.findUniqueOrThrow({
      where: { id: adminReadId },
      select: { read_at: true },
    });
    assert.equal(
      secondRead.read_at?.toISOString(),
      firstRead.read_at?.toISOString(),
      "repeat read does not change the original read timestamp",
    );

    const crossUser = await markNotificationRead(
      tokens.EMPLOYEE.token,
      adminIds[1]!,
    );
    assert.equal(crossUser.response.status, 404, JSON.stringify(crossUser.body));
    assertValid(validators.error, crossUser.body, "readNotification cross user");
    const crossOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: crossOrgId, name: `T52 Other ${crossOrgId}` },
    });
    const crossOrgUser = await createUser(prisma, crossOrgId, "ADMIN");
    const crossOrgNotification = await prisma.notification.create({
      data: {
        user_id: crossOrgUser.id,
        type: "CROSS_ORG",
        deep_link: "/cross-org",
      },
    });
    const crossOrgRead = await markNotificationRead(
      tokens.ADMIN.token,
      crossOrgNotification.id,
    );
    assert.equal(crossOrgRead.response.status, 404, JSON.stringify(crossOrgRead.body));

    const unreadBefore = await prisma.notification.count({
      where: { user_id: tokens.ADMIN.id, read_at: null },
    });
    assert.equal(unreadBefore, 2);
    const readAll = await markAllNotificationsRead(tokens.ADMIN.token);
    assert.equal(readAll.response.status, 200, JSON.stringify(readAll.body));
    assertValid(
      validators.success.readAllNotifications,
      readAll.body,
      "readAllNotifications ADMIN",
    );
    assert.deepEqual(readAll.body.data, { ok: true });
    assert.equal(
      await prisma.notification.count({
        where: { user_id: tokens.ADMIN.id, read_at: null },
      }),
      0,
    );
    assert.ok(
      (await prisma.notification.count({
        where: { user_id: tokens.EMPLOYEE.id, read_at: null },
      })) > 0,
      "read-all does not touch another user's notifications",
    );
    for (const roleName of ["SUPER_ADMIN", "SUPERVISOR", "EMPLOYEE", "VIEWER"] as const) {
      const result = await markAllNotificationsRead(tokens[roleName].token);
      assert.equal(
        result.response.status,
        200,
        `readAllNotifications ${roleName}: ${JSON.stringify(result.body)}`,
      );
      assertValid(
        validators.success.readAllNotifications,
        result.body,
        `readAllNotifications ${roleName}`,
      );
    }
    assert.equal(
      await prisma.notification.count({
        where: { user_id: { in: ROLES.map((roleName) => tokens[roleName].id) }, read_at: null },
      }),
      0,
    );
    assert.equal(
      (await prisma.notification.findUniqueOrThrow({
        where: { id: crossOrgNotification.id },
      })).read_at,
      null,
      "cross-org notification remains unread",
    );

    const badNotificationId = await markNotificationRead(
      tokens.ADMIN.token,
      "not-a-uuid",
    );
    assert.equal(badNotificationId.response.status, 400);
    assertValid(
      validators.error,
      badNotificationId.body,
      "readNotification bad id",
    );

    const badCursor = await fetchNotifications(tokens.ADMIN.token, "?cursor=nope");
    assert.equal(badCursor.response.status, 400, JSON.stringify(badCursor.body));
    const badLimit = await fetchNotifications(tokens.ADMIN.token, "?limit=0");
    assert.equal(badLimit.response.status, 400);
    const hugeLimit = await fetchNotifications(tokens.ADMIN.token, "?limit=201");
    assert.equal(hugeLimit.response.status, 400);

    const anonymousList = await fetchNotifications(undefined);
    assert.equal(anonymousList.response.status, 401);
    const anonymousRead = await markNotificationRead(undefined, adminIds[0]!);
    assert.equal(anonymousRead.response.status, 401);
    const anonymousReadAll = await markAllNotificationsRead(undefined);
    assert.equal(anonymousReadAll.response.status, 401);
  });
});

test("T52-06 putPushToken and deletePushToken cover all roles, upsert, session cleanup and validation", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    for (const roleName of ROLES) {
      const deviceId = `device-${tokens[roleName].id}`;
      const sessionId = await sessionIdFor(prisma, tokens[roleName].id, deviceId);
      const tokenValue = `fcm-${roleName.toLowerCase()}-${randomUUID()}`;
      const put = await registerPushToken(tokens[roleName].token, {
        token: tokenValue,
      });
      assert.equal(
        put.response.status,
        200,
        `putPushToken ${roleName}: ${JSON.stringify(put.body)}`,
      );
      assertValid(
        validators.success.putPushToken,
        put.body,
        `putPushToken ${roleName}`,
      );
      assert.deepEqual(put.body.data, { ok: true });
      const stored = await prisma.push_token.findUniqueOrThrow({
        where: { token: tokenValue },
      });
      assert.equal(stored.session_id, sessionId);
      assert.equal(stored.invalid_at, null);

      const repeated = await registerPushToken(tokens[roleName].token, {
        token: tokenValue,
      });
      assert.equal(repeated.response.status, 200, JSON.stringify(repeated.body));
      assert.equal(
        await prisma.push_token.count({ where: { token: tokenValue } }),
        1,
        "registering the same token twice keeps one row",
      );

      const removed = await unregisterPushToken(tokens[roleName].token);
      assert.equal(
        removed.response.status,
        200,
        `deletePushToken ${roleName}: ${JSON.stringify(removed.body)}`,
      );
      assertValid(
        validators.success.deletePushToken,
        removed.body,
        `deletePushToken ${roleName}`,
      );
      assert.deepEqual(removed.body.data, { ok: true });
      assert.equal(
        await prisma.push_token.count({ where: { session_id: sessionId } }),
        0,
      );
    }

    const adminDevice1 = `device-admin-1-${randomUUID()}`;
    const adminToken1 = await loginUser(tokens.ADMIN, adminDevice1);
    const adminSession1 = await sessionIdFor(
      prisma,
      tokens.ADMIN.id,
      adminDevice1,
    );
    const adminDevice2 = `device-admin-2-${randomUUID()}`;
    const adminToken2 = await loginUser(tokens.ADMIN, adminDevice2);
    const adminSession2 = await sessionIdFor(
      prisma,
      tokens.ADMIN.id,
      adminDevice2,
    );

    const tokenA = `fcm-admin-a-${randomUUID()}`;
    const tokenB = `fcm-admin-b-${randomUUID()}`;
    const tokenC = `fcm-admin-c-${randomUUID()}`;
    assert.equal(
      (await registerPushToken(adminToken1, { token: tokenA })).response.status,
      200,
    );
    assert.equal(
      (await registerPushToken(adminToken2, { token: tokenA })).response.status,
      200,
    );
    const moved = await prisma.push_token.findUniqueOrThrow({
      where: { token: tokenA },
    });
    assert.equal(
      moved.session_id,
      adminSession2,
      "upsert moves an existing token to the current session",
    );

    assert.equal(
      (await registerPushToken(adminToken1, { token: tokenB })).response.status,
      200,
    );
    assert.equal(
      (await registerPushToken(adminToken2, { token: tokenC })).response.status,
      200,
    );
    const removedSession1 = await unregisterPushToken(adminToken1);
    assert.equal(
      removedSession1.response.status,
      200,
      JSON.stringify(removedSession1.body),
    );
    assert.equal(
      await prisma.push_token.count({ where: { session_id: adminSession1 } }),
      0,
      "delete removes only the current session's tokens",
    );
    assert.equal(
      await prisma.push_token.count({ where: { session_id: adminSession2 } }),
      2,
      "another session's tokens stay registered",
    );

    const loggedOut = await invoke(
      logout as Handler,
      makeRequest("POST", "/auth/logout", { token: adminToken2 }),
    );
    assert.equal(loggedOut.response.status, 200, JSON.stringify(loggedOut.body));
    assert.equal(
      await prisma.push_token.count({ where: { session_id: adminSession2 } }),
      0,
      "logout cleans up push tokens for the revoked session family",
    );

    const missingToken = await registerPushToken(tokens.ADMIN.token, {});
    assert.equal(missingToken.response.status, 400, JSON.stringify(missingToken.body));
    assert.equal(missingToken.body.error?.code, "VALIDATION_FAILED");
    assertValid(validators.error, missingToken.body, "putPushToken missing token");
    const blankToken = await registerPushToken(tokens.ADMIN.token, {
      token: "   ",
    });
    assert.equal(blankToken.response.status, 400, JSON.stringify(blankToken.body));
    const numericToken = await registerPushToken(tokens.ADMIN.token, {
      token: 123,
    });
    assert.equal(numericToken.response.status, 400, JSON.stringify(numericToken.body));
    const anonymousPut = await registerPushToken(undefined, { token: "fcm-anon" });
    assert.equal(anonymousPut.response.status, 401);
    const anonymousDelete = await unregisterPushToken(undefined);
    assert.equal(anonymousDelete.response.status, 401);
    const anonymousDeleteResult = await anonymousDelete;
    assertValid(
      validators.error,
      anonymousDeleteResult.body,
      "deletePushToken anonymous",
    );
  });
});
