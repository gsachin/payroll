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
import { GET as getDayHistory } from "../src/app/api/mobile/v1/attendance/days/[id]/history/route";
import {
  GET as listRequests,
  POST as createRequest,
} from "../src/app/api/mobile/v1/requests/route";
import { GET as getRequest } from "../src/app/api/mobile/v1/requests/[id]/route";
import { POST as addMessage } from "../src/app/api/mobile/v1/requests/[id]/messages/route";
import { POST as decideRequest } from "../src/app/api/mobile/v1/requests/[id]/decision/route";
import { POST as cancelRequest } from "../src/app/api/mobile/v1/requests/[id]/cancel/route";
import { POST as saveTimesheet } from "../src/app/api/mobile/v1/timesheets/route";
import { GET as getTimesheet } from "../src/app/api/mobile/v1/timesheets/[id]/route";
import { decryptPii } from "../src/server/platform/piiCrypto";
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

process.env.AUTH_SECRET ??= "t51-test-secret-0123456789abcdef";
process.env.PII_ENCRYPTION_KEY ??= Buffer.alloc(32, 9).toString("base64");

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
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T51 tests",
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
  const name = `erp_t51_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
      data: { id: orgId, name: `T51 Organization ${orgId}` },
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
  const email = `t51-${id}@example.test`;
  const password = "Password123!";
  const name = fullName ?? `T51 ${role}`;
  await prisma.user_account.create({
    data: {
      id,
      org_id: orgId,
      role,
      full_name: name,
      email,
      password_hash: await bcrypt.hash(password, 4),
      status: "ACTIVE",
      joined_on: new Date("2026-01-01T00:00:00.000Z"),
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
      listRequests: success("/requests", "get"),
      createRequest: success("/requests", "post"),
      getRequest: success("/requests/{id}", "get"),
      addMessage: success("/requests/{id}/messages", "post"),
      decideRequest: success("/requests/{id}/decision", "post"),
      cancelRequest: success("/requests/{id}/cancel", "post"),
      saveTimesheet: success("/timesheets", "post"),
      getTimesheet: success("/timesheets/{id}", "get"),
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
    "x-forwarded-for": "203.0.113.51",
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

async function enrollPin(token: string, pin = "1234", password = "Password123!") {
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
}

async function issuePinGrant(
  token: string,
  action: string,
  resourceId: string | undefined,
  pin = "1234",
): Promise<string> {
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
  return (result.body.data as { grant: string }).grant;
}

async function seedPlacement(
  prisma: TestPrisma,
  orgId: string,
  input: {
    employeeId: string;
    supervisorId?: string;
    startDate?: string;
    endDate?: string;
  },
) {
  const suffix = randomUUID().slice(0, 8);
  const project = await prisma.project.create({
    data: {
      org_id: orgId,
      kind: "INTERNAL",
      name: `T51 Project ${suffix}`,
      status: "ACTIVE",
      start_date: dateOnly("2026-01-01"),
    },
  });
  const jobRole = await prisma.job_role.create({
    data: {
      org_id: orgId,
      code: `T51-${suffix}`,
      name: `T51 Role ${suffix}`,
      bill_rate_paise: BigInt(100000),
      cost_rate_paise: BigInt(70000),
      night_allowance_paise: BigInt(0),
      other_allowance_paise: BigInt(0),
    },
  });
  return prisma.placement.create({
    data: {
      org_id: orgId,
      employee_id: input.employeeId,
      project_id: project.id,
      job_role_id: jobRole.id,
      supervisor_id: input.supervisorId ?? null,
      start_date: dateOnly(input.startDate ?? "2026-01-01"),
      ...(input.endDate ? { end_date: dateOnly(input.endDate) } : {}),
    },
  });
}

async function seedLeaveType(
  prisma: TestPrisma,
  orgId: string,
  code = "CL",
): Promise<{ id: string; code: string; name: string }> {
  return prisma.leave_type.create({
    data: {
      org_id: orgId,
      code,
      name: `Leave ${code}`,
      paid: true,
      billable: false,
      annual_days: "0.00",
      active: true,
    },
  });
}

async function seedOpeningBalance(
  prisma: TestPrisma,
  input: {
    employeeId: string;
    leaveTypeId: string;
    days?: string;
    createdBy: string;
  },
) {
  return prisma.leave_ledger_entry.create({
    data: {
      employee_id: input.employeeId,
      leave_type_id: input.leaveTypeId,
      entry_type: "OPENING",
      days_delta: input.days ?? "5.00",
      effective_date: dateOnly("2026-01-01"),
      created_by: input.createdBy,
    },
  });
}

async function seedReceiptFile(
  prisma: TestPrisma,
  input: {
    orgId: string;
    uploadedBy: string;
    status?: "PENDING" | "READY";
    kind?: string;
  },
): Promise<string> {
  const id = randomUUID();
  await prisma.file_object.create({
    data: {
      id,
      org_id: input.orgId,
      kind: input.kind ?? "RECEIPT",
      storage_key: `${input.orgId}/${id}`,
      file_name: "receipt.png",
      content_type: "image/png",
      size_bytes: BigInt(128),
      status: input.status ?? "READY",
      uploaded_by: input.uploadedBy,
      sha256: "a".repeat(64),
    },
  });
  return id;
}

type RequestDto = {
  id: string;
  type: string;
  status: string;
  summary: string;
  details: Record<string, unknown>;
  messages?: Array<{
    id: string;
    authorName: string;
    body: string;
    createdAt: string;
  }>;
  version: number;
};

type TimesheetDto = {
  id: string;
  weekStart: string;
  days: Array<{
    workDate: string;
    placementId?: string;
    status: string;
    note?: string;
  }>;
  submit: boolean;
  status: string;
  version: number;
};

async function postRequest(
  token: string | undefined,
  body: unknown,
  options: {
    idempotencyKey?: string;
    stepUpGrant?: string;
  } = {},
): Promise<ApiResult> {
  return invoke(
    createRequest as Handler,
    makeRequest("POST", "/requests", {
      token,
      body,
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
      stepUpGrant: options.stepUpGrant,
    }),
  );
}

async function createLeaveRequest(
  token: string,
  body: Record<string, unknown>,
  idempotencyKey = randomUUID(),
): Promise<ApiResult> {
  return postRequest(token, body, { idempotencyKey });
}

test("T51-01 double approve applies once", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const adminToken = await loginUser(admin);
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const employeeToken = await loginUser(employee);
    await seedPlacement(prisma, orgId, {
      employeeId: employee.id,
      supervisorId: admin.id,
    });
    const leaveType = await seedLeaveType(prisma, orgId);
    await seedOpeningBalance(prisma, {
      employeeId: employee.id,
      leaveTypeId: leaveType.id,
      createdBy: admin.id,
    });

    const created = await createLeaveRequest(employeeToken, {
      type: "LEAVE",
      leaveTypeId: leaveType.id,
      fromDate: "2026-02-02",
      toDate: "2026-02-03",
      message: "Family event",
    });
    assert.equal(created.response.status, 200, JSON.stringify(created.body));
    assertValid(validators.success.createRequest, created.body, "createRequest");
    const request = created.body.data as RequestDto;
    assert.equal(request.type, "LEAVE");
    assert.equal(request.status, "WAITING");
    assert.equal(request.version, 1);
    assert.equal(request.details.requestedDays, 2);

    const decisionKey = randomUUID();
    const approvalBody = {
      decision: "APPROVE",
      comment: "Approved",
      version: 1,
    };
    const approved = await invoke(
      decideRequest as Handler,
      makeRequest("POST", `/requests/${request.id}/decision`, {
        token: adminToken,
        body: approvalBody,
        idempotencyKey: decisionKey,
      }),
      { id: request.id },
    );
    assert.equal(approved.response.status, 200, JSON.stringify(approved.body));
    assertValid(
      validators.success.decideRequest,
      approved.body,
      "decideRequest",
    );
    const approvedRequest = approved.body.data as RequestDto;
    assert.equal(approvedRequest.status, "APPROVED");
    assert.equal(approvedRequest.version, 2);

    const ledgerAfterFirst = await prisma.leave_ledger_entry.findMany({
      where: { request_id: request.id },
    });
    assert.equal(ledgerAfterFirst.length, 1);
    assert.equal(ledgerAfterFirst[0]!.entry_type, "USAGE");
    assert.equal(Number(ledgerAfterFirst[0]!.days_delta), -2);
    assert.equal(
      await prisma.attendance_day.count({
        where: { employee_id: employee.id, status: "LEAVE" },
      }),
      2,
    );
    assert.equal(
      await prisma.attendance_change.count({
        where: { source_request_id: request.id },
      }),
      2,
    );

    const replay = await invoke(
      decideRequest as Handler,
      makeRequest("POST", `/requests/${request.id}/decision`, {
        token: adminToken,
        body: approvalBody,
        idempotencyKey: decisionKey,
      }),
      { id: request.id },
    );
    assert.equal(replay.response.status, 200, JSON.stringify(replay.body));
    assertValid(
      validators.success.decideRequest,
      replay.body,
      "decideRequest replay",
    );
    assert.equal((replay.body.data as RequestDto).status, "APPROVED");
    assert.equal(
      await prisma.leave_ledger_entry.count({
        where: { request_id: request.id },
      }),
      1,
      "replay does not append another ledger row",
    );
    assert.equal(
      await prisma.attendance_day.count({
        where: { employee_id: employee.id, status: "LEAVE" },
      }),
      2,
      "replay does not write extra attendance days",
    );
    assert.equal(
      await prisma.attendance_change.count({
        where: { source_request_id: request.id },
      }),
      2,
      "replay does not write extra change history",
    );

    const stale = await invoke(
      decideRequest as Handler,
      makeRequest("POST", `/requests/${request.id}/decision`, {
        token: adminToken,
        body: approvalBody,
        idempotencyKey: randomUUID(),
      }),
      { id: request.id },
    );
    assert.equal(stale.response.status, 412, JSON.stringify(stale.body));
    assertValid(validators.error, stale.body, "stale decision");
    assert.equal(stale.body.error?.code, "VERSION_CONFLICT");

    const alreadyDecided = await invoke(
      decideRequest as Handler,
      makeRequest("POST", `/requests/${request.id}/decision`, {
        token: adminToken,
        body: { ...approvalBody, version: 2 },
        idempotencyKey: randomUUID(),
      }),
      { id: request.id },
    );
    assert.equal(
      alreadyDecided.response.status,
      409,
      JSON.stringify(alreadyDecided.body),
    );
    assertValid(validators.error, alreadyDecided.body, "double approve");
    assert.equal(alreadyDecided.body.error?.code, "CONFLICT");

    assert.equal(
      await prisma.leave_ledger_entry.count({
        where: { request_id: request.id },
      }),
      1,
      "double approve never applies the ledger effect twice",
    );
    assert.equal(
      await prisma.attendance_change.count({
        where: { source_request_id: request.id },
      }),
      2,
      "double approve never duplicates attendance changes",
    );
  });
});

test("T51-02 supervisor limited to own team", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const adminToken = await loginUser(admin);
    const supervisorOne = await createUser(prisma, orgId, "SUPERVISOR");
    const supOneToken = await loginUser(supervisorOne);
    const supervisorTwo = await createUser(prisma, orgId, "SUPERVISOR");
    await loginUser(supervisorTwo);
    const employeeOne = await createUser(prisma, orgId, "EMPLOYEE");
    const empOneToken = await loginUser(employeeOne);
    const employeeTwo = await createUser(prisma, orgId, "EMPLOYEE");
    const empTwoToken = await loginUser(employeeTwo);

    await seedPlacement(prisma, orgId, {
      employeeId: employeeOne.id,
      supervisorId: supervisorOne.id,
    });
    await seedPlacement(prisma, orgId, {
      employeeId: employeeTwo.id,
      supervisorId: supervisorTwo.id,
    });
    const leaveType = await seedLeaveType(prisma, orgId);
    await seedOpeningBalance(prisma, {
      employeeId: employeeOne.id,
      leaveTypeId: leaveType.id,
      createdBy: admin.id,
    });
    await seedOpeningBalance(prisma, {
      employeeId: employeeTwo.id,
      leaveTypeId: leaveType.id,
      createdBy: admin.id,
    });

    const requestOne = await createLeaveRequest(empOneToken, {
      type: "LEAVE",
      leaveTypeId: leaveType.id,
      fromDate: "2026-03-02",
      toDate: "2026-03-02",
      message: "Team one leave",
    });
    assert.equal(requestOne.response.status, 200, JSON.stringify(requestOne.body));
    const requestTwo = await createLeaveRequest(empTwoToken, {
      type: "LEAVE",
      leaveTypeId: leaveType.id,
      fromDate: "2026-03-02",
      toDate: "2026-03-02",
      message: "Team two leave",
    });
    assert.equal(requestTwo.response.status, 200, JSON.stringify(requestTwo.body));
    const one = requestOne.body.data as RequestDto;
    const two = requestTwo.body.data as RequestDto;

    const supOneList = await invoke(
      listRequests as Handler,
      makeRequest("GET", "/requests", { token: supOneToken }),
    );
    assert.equal(supOneList.response.status, 200, JSON.stringify(supOneList.body));
    assertValid(validators.success.listRequests, supOneList.body, "supervisor inbox");
    const visible = supOneList.body.data as RequestDto[];
    assert.deepEqual(
      visible.map((row) => row.id),
      [one.id],
      "supervisor sees only requests for their own team",
    );

    const supOneGetOwn = await invoke(
      getRequest as Handler,
      makeRequest("GET", `/requests/${one.id}`, { token: supOneToken }),
      { id: one.id },
    );
    assert.equal(supOneGetOwn.response.status, 200, JSON.stringify(supOneGetOwn.body));

    const supOneGetOther = await invoke(
      getRequest as Handler,
      makeRequest("GET", `/requests/${two.id}`, { token: supOneToken }),
      { id: two.id },
    );
    assert.equal(
      supOneGetOther.response.status,
      403,
      JSON.stringify(supOneGetOther.body),
    );
    assertValid(validators.error, supOneGetOther.body, "out-of-team get");
    assert.equal(supOneGetOther.body.error?.code, "FORBIDDEN");

    const supOneDecisionOther = await invoke(
      decideRequest as Handler,
      makeRequest("POST", `/requests/${two.id}/decision`, {
        token: supOneToken,
        body: { decision: "APPROVE", version: 1 },
        idempotencyKey: randomUUID(),
      }),
      { id: two.id },
    );
    assert.equal(
      supOneDecisionOther.response.status,
      403,
      JSON.stringify(supOneDecisionOther.body),
    );
    assertValid(validators.error, supOneDecisionOther.body, "out-of-team decision");
    assert.equal(supOneDecisionOther.body.error?.code, "FORBIDDEN");
    const stillWaiting = await prisma.request.findUniqueOrThrow({
      where: { id: two.id },
    });
    assert.equal(stillWaiting.status, "WAITING");

    const supOneDecisionOwn = await invoke(
      decideRequest as Handler,
      makeRequest("POST", `/requests/${one.id}/decision`, {
        token: supOneToken,
        body: { decision: "APPROVE", version: 1 },
        idempotencyKey: randomUUID(),
      }),
      { id: one.id },
    );
    assert.equal(
      supOneDecisionOwn.response.status,
      200,
      JSON.stringify(supOneDecisionOwn.body),
    );
    assertValid(
      validators.success.decideRequest,
      supOneDecisionOwn.body,
      "in-team decision",
    );
    assert.equal((supOneDecisionOwn.body.data as RequestDto).status, "APPROVED");

    const adminList = await invoke(
      listRequests as Handler,
      makeRequest("GET", "/requests", { token: adminToken }),
    );
    assert.equal(adminList.response.status, 200, JSON.stringify(adminList.body));
    assert.equal((adminList.body.data as RequestDto[]).length, 2);

    const adminOverride = await invoke(
      decideRequest as Handler,
      makeRequest("POST", `/requests/${two.id}/decision`, {
        token: adminToken,
        body: { decision: "APPROVE", version: 1 },
        idempotencyKey: randomUUID(),
      }),
      { id: two.id },
    );
    assert.equal(
      adminOverride.response.status,
      200,
      JSON.stringify(adminOverride.body),
    );
    assert.equal((adminOverride.body.data as RequestDto).status, "APPROVED");

    const empList = await invoke(
      listRequests as Handler,
      makeRequest("GET", "/requests", { token: empOneToken }),
    );
    assert.equal(empList.response.status, 200, JSON.stringify(empList.body));
    assert.deepEqual(
      (empList.body.data as RequestDto[]).map((row) => row.id),
      [one.id],
      "employee sees only their own request",
    );
  });
});

test("T51-03 approved leave writes attendance with change history", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const supervisor = await createUser(prisma, orgId, "SUPERVISOR");
    const supervisorToken = await loginUser(supervisor);
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const employeeToken = await loginUser(employee);
    const leaveType = await seedLeaveType(prisma, orgId, "EL");
    await seedPlacement(prisma, orgId, {
      employeeId: employee.id,
      supervisorId: supervisor.id,
    });
    await seedOpeningBalance(prisma, {
      employeeId: employee.id,
      leaveTypeId: leaveType.id,
      days: "4.00",
      createdBy: supervisor.id,
    });

    const created = await createLeaveRequest(employeeToken, {
      type: "LEAVE",
      leaveTypeId: leaveType.id,
      fromDate: "2026-04-06",
      toDate: "2026-04-07",
      message: "Personal leave",
    });
    assert.equal(created.response.status, 200, JSON.stringify(created.body));
    const request = created.body.data as RequestDto;

    const fetched = await invoke(
      getRequest as Handler,
      makeRequest("GET", `/requests/${request.id}`, { token: supervisorToken }),
      { id: request.id },
    );
    assert.equal(fetched.response.status, 200, JSON.stringify(fetched.body));
    assertValid(validators.success.getRequest, fetched.body, "getRequest");
    assert.deepEqual(
      (fetched.body.data as RequestDto).details,
      {
        leaveTypeId: leaveType.id,
        leaveTypeName: leaveType.name,
        fromDate: "2026-04-06",
        toDate: "2026-04-07",
        requestedDays: 2,
        reason: "Personal leave",
      },
    );

    const approved = await invoke(
      decideRequest as Handler,
      makeRequest("POST", `/requests/${request.id}/decision`, {
        token: supervisorToken,
        body: { decision: "APPROVE", comment: "Enjoy", version: 1 },
        idempotencyKey: randomUUID(),
      }),
      { id: request.id },
    );
    assert.equal(approved.response.status, 200, JSON.stringify(approved.body));
    assertValid(
      validators.success.decideRequest,
      approved.body,
      "decideRequest leave",
    );

    const days = await prisma.attendance_day.findMany({
      where: { employee_id: employee.id },
      orderBy: { work_date: "asc" },
    });
    assert.equal(days.length, 2);
    assert.deepEqual(
      days.map((day) => day.work_date.toISOString().slice(0, 10)),
      ["2026-04-06", "2026-04-07"],
    );
    for (const day of days) {
      assert.equal(day.status, "LEAVE");
      assert.equal(day.leave_type_id, leaveType.id);
      assert.equal(day.mark_source, "APPROVAL");
      assert.equal(day.marked_by_id, supervisor.id);
    }

    const changes = await prisma.attendance_change.findMany({
      where: { source_request_id: request.id },
      orderBy: { created_at: "asc" },
    });
    assert.equal(changes.length, 2);
    for (const change of changes) {
      assert.equal(change.actor_id, supervisor.id);
      assert.ok(change.reason.length > 0);
      assert.equal(
        (change.new_values as Record<string, unknown>).status,
        "LEAVE",
      );
      assert.equal(
        (change.old_values as Record<string, unknown>).status,
        null,
      );
    }

    for (const day of days) {
      const history = await invoke(
        getDayHistory as Handler,
        makeRequest("GET", `/attendance/days/${day.id}/history`, {
          token: supervisorToken,
        }),
        { id: day.id },
      );
      assert.equal(history.response.status, 200, JSON.stringify(history.body));
      const rows = history.body.data as Array<Record<string, unknown>>;
      assert.equal(rows.length, 1);
      assert.equal(
        (rows[0]!.newValues as Record<string, unknown>).status,
        "LEAVE",
      );
    }

    const usages = await prisma.leave_ledger_entry.findMany({
      where: { request_id: request.id },
    });
    assert.equal(usages.length, 1);
    assert.equal(usages[0]!.entry_type, "USAGE");
    assert.equal(Number(usages[0]!.days_delta), -2);
  });
});

test("T51-04 expense without receipt refused", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const adminToken = await loginUser(admin);
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const employeeToken = await loginUser(employee);

    const absent = await postRequest(employeeToken, {
      type: "EXPENSE",
      amountPaise: 10000,
      expenseDate: "2026-02-10",
      category: "TRAVEL",
      message: "Taxi fare",
    });
    assert.equal(absent.response.status, 400, JSON.stringify(absent.body));
    assertValid(validators.error, absent.body, "expense without receipt");
    assert.equal(absent.body.error?.code, "VALIDATION_FAILED");
    assert.ok(
      absent.body.error?.fields?.some((field) => field.path === "receiptFileId"),
    );

    const missing = await postRequest(employeeToken, {
      type: "EXPENSE",
      amountPaise: 10000,
      expenseDate: "2026-02-10",
      category: "TRAVEL",
      receiptFileId: randomUUID(),
      message: "Taxi fare",
    });
    assert.equal(missing.response.status, 404, JSON.stringify(missing.body));
    assert.equal(missing.body.error?.code, "NOT_FOUND");

    const pendingReceipt = await seedReceiptFile(prisma, {
      orgId,
      uploadedBy: employee.id,
      status: "PENDING",
    });
    const notReady = await postRequest(employeeToken, {
      type: "EXPENSE",
      amountPaise: 10000,
      expenseDate: "2026-02-10",
      category: "TRAVEL",
      receiptFileId: pendingReceipt,
      message: "Taxi fare",
    });
    assert.equal(notReady.response.status, 400, JSON.stringify(notReady.body));
    assert.equal(notReady.body.error?.code, "VALIDATION_FAILED");

    const receipt = await seedReceiptFile(prisma, {
      orgId,
      uploadedBy: employee.id,
    });
    const created = await postRequest(employeeToken, {
      type: "EXPENSE",
      amountPaise: 10000,
      expenseDate: "2026-02-10",
      category: "TRAVEL",
      receiptFileId: receipt,
      message: "Taxi fare",
    });
    assert.equal(created.response.status, 200, JSON.stringify(created.body));
    assertValid(validators.success.createRequest, created.body, "expense request");
    const request = created.body.data as RequestDto;
    assert.equal(request.details.amountPaise, 10000);
    assert.equal(request.details.receiptFileId, receipt);
    assert.equal(request.details.payoutChannel, "PAYROLL");

    const decisionKey = randomUUID();
    const approved = await invoke(
      decideRequest as Handler,
      makeRequest("POST", `/requests/${request.id}/decision`, {
        token: adminToken,
        body: {
          decision: "APPROVE",
          approvedAmountPaise: 9000,
          comment: "Partially approved",
          version: 1,
        },
        idempotencyKey: decisionKey,
      }),
      { id: request.id },
    );
    assert.equal(approved.response.status, 200, JSON.stringify(approved.body));
    assertValid(
      validators.success.decideRequest,
      approved.body,
      "decideRequest expense",
    );

    const claim = await prisma.expense_claim.findUniqueOrThrow({
      where: { request_id: request.id },
    });
    assert.equal(claim.amount_paise, BigInt(10000));
    assert.equal(claim.approved_amount_paise, BigInt(9000));
    assert.equal(claim.receipt_file_id, receipt);
    assert.equal(
      await prisma.expense_recovery.count({
        where: { employee_id: employee.id },
      }),
      0,
      "expense approval never creates an expense recovery",
    );

    const replay = await invoke(
      decideRequest as Handler,
      makeRequest("POST", `/requests/${request.id}/decision`, {
        token: adminToken,
        body: {
          decision: "APPROVE",
          approvedAmountPaise: 9000,
          comment: "Partially approved",
          version: 1,
        },
        idempotencyKey: decisionKey,
      }),
      { id: request.id },
    );
    assert.equal(replay.response.status, 200, JSON.stringify(replay.body));
    assert.equal(
      await prisma.expense_recovery.count({
        where: { employee_id: employee.id },
      }),
      0,
    );
  });
});

test("T51-05 profile change requires step-up for bank and ID", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const adminToken = await loginUser(admin);
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const employeeToken = await loginUser(employee);
    await enrollPin(employeeToken);

    const changes = {
      fullName: "Updated Employee",
      bankAccountName: "Updated Holder",
      bankAccountNumber: "123456789012",
      bankIfsc: "HDFC0001234",
      idNumber: "234567890123",
    };
    const noStepUp = await postRequest(employeeToken, {
      type: "PROFILE_CHANGE",
      changes,
    });
    assert.equal(
      noStepUp.response.status,
      412,
      JSON.stringify(noStepUp.body),
    );
    assertValid(validators.error, noStepUp.body, "profile step-up required");
    assert.equal(noStepUp.body.error?.code, "STEP_UP_REQUIRED");

    const grant = await issuePinGrant(employeeToken, "createRequest", employee.id);
    const key = randomUUID();
    const created = await postRequest(
      employeeToken,
      { type: "PROFILE_CHANGE", changes },
      { idempotencyKey: key, stepUpGrant: grant },
    );
    assert.equal(created.response.status, 200, JSON.stringify(created.body));
    assertValid(validators.success.createRequest, created.body, "profile request");
    const request = created.body.data as RequestDto;
    assert.equal(request.type, "PROFILE_CHANGE");
    assert.equal(request.status, "WAITING");
    const serialized = JSON.stringify(created.body);
    assert.equal(serialized.includes("123456789012"), false);
    assert.equal(serialized.includes("234567890123"), false);
    assert.equal(serialized.includes("HDFC0001234"), false);

    const beforeApproval = await prisma.user_account.findUniqueOrThrow({
      where: { id: employee.id },
    });
    assert.equal(beforeApproval.bank_last4, null);
    assert.equal(beforeApproval.id_last4, null);
    assert.equal(beforeApproval.full_name, employee.fullName);

    const replay = await postRequest(
      employeeToken,
      { type: "PROFILE_CHANGE", changes },
      { idempotencyKey: key, stepUpGrant: grant },
    );
    assert.equal(replay.response.status, 200, JSON.stringify(replay.body));
    assert.equal((replay.body.data as RequestDto).id, request.id);
    assert.equal(
      await prisma.request.count({ where: { id: request.id } }),
      1,
      "replay does not create a second request",
    );

    const fetched = await invoke(
      getRequest as Handler,
      makeRequest("GET", `/requests/${request.id}`, { token: employeeToken }),
      { id: request.id },
    );
    assert.equal(fetched.response.status, 200, JSON.stringify(fetched.body));
    assertValid(validators.success.getRequest, fetched.body, "profile get");
    const fetchedText = JSON.stringify(fetched.body);
    assert.equal(fetchedText.includes("123456789012"), false);
    assert.equal(fetchedText.includes("234567890123"), false);
    assert.equal(fetchedText.includes("HDFC0001234"), false);

    const approved = await invoke(
      decideRequest as Handler,
      makeRequest("POST", `/requests/${request.id}/decision`, {
        token: adminToken,
        body: { decision: "APPROVE", comment: "Verified", version: 1 },
        idempotencyKey: randomUUID(),
      }),
      { id: request.id },
    );
    assert.equal(approved.response.status, 200, JSON.stringify(approved.body));
    assert.equal((approved.body.data as RequestDto).status, "APPROVED");

    const after = await prisma.user_account.findUniqueOrThrow({
      where: { id: employee.id },
    });
    assert.equal(after.full_name, "Updated Employee");
    assert.equal(after.bank_last4, "9012");
    assert.equal(after.id_last4, "0123");
    assert.equal(decryptPii(after.bank_account_no_enc!), "123456789012");
    assert.equal(decryptPii(after.id_number_enc!), "234567890123");
    assert.equal(decryptPii(after.bank_ifsc_enc!), "HDFC0001234");
    assert.equal(decryptPii(after.bank_account_name_enc!), "Updated Holder");

    const sessions = await prisma.device_session.findMany({
      where: { user_id: employee.id },
    });
    assert.ok(sessions.length > 0);
    assert.ok(
      sessions.every((session) => session.revoked_at !== null),
      "approval revokes the user's sessions",
    );
    const audit = await prisma.security_audit_log.findFirst({
      where: {
        org_id: orgId,
        action: "profileChange.applied",
        result: "ALLOW",
      },
    });
    assert.ok(audit, "profile change application is audited");
  });
});

test("T51-06 saveTimesheet, getTimesheet and approval apply attendance changes", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const employeeToken = await loginUser(employee);
    const otherEmployee = await createUser(prisma, orgId, "EMPLOYEE");
    const otherEmployeeToken = await loginUser(otherEmployee);
    const placement = await seedPlacement(prisma, orgId, {
      employeeId: employee.id,
      supervisorId: tokens.SUPERVISOR.id,
    });

    const weekBody = {
      weekStart: "2026-02-02",
      days: [
        {
          workDate: "2026-02-02",
          placementId: placement.id,
          status: "PRESENT",
        },
        {
          workDate: "2026-02-03",
          status: "HALF_DAY",
          note: "Left early",
        },
      ],
      submit: false,
      version: 0,
    };
    const draftKey = randomUUID();
    const draft = await invoke(
      saveTimesheet as Handler,
      makeRequest("POST", "/timesheets", {
        token: employeeToken,
        body: weekBody,
        idempotencyKey: draftKey,
      }),
    );
    assert.equal(draft.response.status, 200, JSON.stringify(draft.body));
    assertValid(validators.success.saveTimesheet, draft.body, "saveTimesheet");
    const drafted = draft.body.data as TimesheetDto;
    assert.equal(drafted.weekStart, "2026-02-02");
    assert.equal(drafted.status, "DRAFT");
    assert.equal(drafted.submit, false);
    assert.equal(drafted.version, 1);
    assert.equal(drafted.days.length, 2);

    const draftReplay = await invoke(
      saveTimesheet as Handler,
      makeRequest("POST", "/timesheets", {
        token: employeeToken,
        body: weekBody,
        idempotencyKey: draftKey,
      }),
    );
    assert.equal(
      draftReplay.response.status,
      200,
      JSON.stringify(draftReplay.body),
    );
    assert.equal((draftReplay.body.data as TimesheetDto).id, drafted.id);
    assert.equal(
      await prisma.timesheet_week.count({ where: { employee_id: employee.id } }),
      1,
    );

    for (const invalid of [
      { ...weekBody, weekStart: "2026-02-03" },
      { ...weekBody, days: [{ workDate: "2026-02-02", status: "NOPE" }] },
      {
        ...weekBody,
        days: [
          { workDate: "2026-02-02", status: "PRESENT" },
          { workDate: "2026-02-02", status: "WFH" },
        ],
      },
    ]) {
      const result = await invoke(
        saveTimesheet as Handler,
        makeRequest("POST", "/timesheets", {
          token: employeeToken,
          body: invalid,
          idempotencyKey: randomUUID(),
        }),
      );
      assert.equal(
        result.response.status,
        400,
        `invalid timesheet ${JSON.stringify(invalid)}: ${JSON.stringify(result.body)}`,
      );
      assertValid(validators.error, result.body, "invalid saveTimesheet");
      assert.equal(result.body.error?.code, "VALIDATION_FAILED");
    }

    for (const role of ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"] as const) {
      const denied = await invoke(
        saveTimesheet as Handler,
        makeRequest("POST", "/timesheets", {
          token: tokens[role].token,
          body: { ...weekBody, version: 0 },
          idempotencyKey: randomUUID(),
        }),
      );
      assert.equal(
        denied.response.status,
        403,
        `${role}: ${JSON.stringify(denied.body)}`,
      );
      assertValid(validators.error, denied.body, `saveTimesheet ${role}`);
      assert.equal(denied.body.error?.code, "FORBIDDEN");
    }

    const submitKey = randomUUID();
    const submitBody = { ...weekBody, submit: true, version: 1 };
    const submitted = await invoke(
      saveTimesheet as Handler,
      makeRequest("POST", "/timesheets", {
        token: employeeToken,
        body: submitBody,
        idempotencyKey: submitKey,
      }),
    );
    assert.equal(submitted.response.status, 200, JSON.stringify(submitted.body));
    assertValid(validators.success.saveTimesheet, submitted.body, "submitTimesheet");
    const submittedDto = submitted.body.data as TimesheetDto;
    assert.equal(submittedDto.id, drafted.id);
    assert.equal(submittedDto.status, "SUBMITTED");
    assert.equal(submittedDto.submit, true);
    assert.equal(submittedDto.version, 2);

    const submitReplay = await invoke(
      saveTimesheet as Handler,
      makeRequest("POST", "/timesheets", {
        token: employeeToken,
        body: submitBody,
        idempotencyKey: submitKey,
      }),
    );
    assert.equal(
      submitReplay.response.status,
      200,
      JSON.stringify(submitReplay.body),
    );
    assert.equal(
      await prisma.request.count({
        where: { type: "TIMESHEET", requester_id: employee.id },
      }),
      1,
      "replayed submit does not create another request",
    );

    const week = await prisma.timesheet_week.findUniqueOrThrow({
      where: { id: drafted.id },
    });
    assert.ok(week.request_id, "submit creates a linked TIMESHEET request");
    const requestId = week.request_id!;

    const own = await invoke(
      getTimesheet as Handler,
      makeRequest("GET", `/timesheets/${drafted.id}`, { token: employeeToken }),
      { id: drafted.id },
    );
    assert.equal(own.response.status, 200, JSON.stringify(own.body));
    assertValid(validators.success.getTimesheet, own.body, "getTimesheet own");
    assert.equal((own.body.data as TimesheetDto).status, "SUBMITTED");

    const supervisorGet = await invoke(
      getTimesheet as Handler,
      makeRequest("GET", `/timesheets/${drafted.id}`, {
        token: tokens.SUPERVISOR.token,
      }),
      { id: drafted.id },
    );
    assert.equal(
      supervisorGet.response.status,
      200,
      JSON.stringify(supervisorGet.body),
    );
    assertValid(
      validators.success.getTimesheet,
      supervisorGet.body,
      "getTimesheet supervisor",
    );

    const adminGet = await invoke(
      getTimesheet as Handler,
      makeRequest("GET", `/timesheets/${drafted.id}`, {
        token: tokens.ADMIN.token,
      }),
      { id: drafted.id },
    );
    assert.equal(adminGet.response.status, 200, JSON.stringify(adminGet.body));

    const otherGet = await invoke(
      getTimesheet as Handler,
      makeRequest("GET", `/timesheets/${drafted.id}`, {
        token: otherEmployeeToken,
      }),
      { id: drafted.id },
    );
    assert.equal(otherGet.response.status, 403, JSON.stringify(otherGet.body));
    assertValid(validators.error, otherGet.body, "other employee timesheet");
    assert.equal(otherGet.body.error?.code, "FORBIDDEN");

    const viewerGet = await invoke(
      getTimesheet as Handler,
      makeRequest("GET", `/timesheets/${drafted.id}`, {
        token: tokens.VIEWER.token,
      }),
      { id: drafted.id },
    );
    assert.equal(viewerGet.response.status, 403, JSON.stringify(viewerGet.body));
    assertValid(validators.error, viewerGet.body, "viewer timesheet");
    assert.equal(viewerGet.body.error?.code, "FORBIDDEN");

    const invalidGet = await invoke(
      getTimesheet as Handler,
      makeRequest("GET", "/timesheets/not-a-uuid", {
        token: employeeToken,
      }),
      { id: "not-a-uuid" },
    );
    assert.equal(invalidGet.response.status, 400, JSON.stringify(invalidGet.body));
    assertValid(validators.error, invalidGet.body, "invalid timesheet id");

    const unknownGet = await invoke(
      getTimesheet as Handler,
      makeRequest("GET", `/timesheets/${randomUUID()}`, {
        token: employeeToken,
      }),
      { id: randomUUID() },
    );
    assert.equal(unknownGet.response.status, 404, JSON.stringify(unknownGet.body));
    assertValid(validators.error, unknownGet.body, "unknown timesheet");

    const approved = await invoke(
      decideRequest as Handler,
      makeRequest("POST", `/requests/${requestId}/decision`, {
        token: tokens.ADMIN.token,
        body: { decision: "APPROVE", comment: "Looks right", version: 1 },
        idempotencyKey: randomUUID(),
      }),
      { id: requestId },
    );
    assert.equal(approved.response.status, 200, JSON.stringify(approved.body));
    assertValid(
      validators.success.decideRequest,
      approved.body,
      "decide timesheet",
    );
    assert.equal((approved.body.data as RequestDto).status, "APPROVED");

    const attendance = await prisma.attendance_day.findMany({
      where: { employee_id: employee.id },
      orderBy: { work_date: "asc" },
    });
    assert.equal(attendance.length, 2);
    assert.deepEqual(
      attendance.map((day) => day.status),
      ["PRESENT", "HALF_DAY"],
    );
    assert.ok(attendance.every((day) => day.mark_source === "APPROVAL"));
    assert.equal(
      await prisma.attendance_change.count({
        where: { source_request_id: requestId },
      }),
      2,
      "timesheet approval appends one change per day",
    );

    const afterApproval = await invoke(
      getTimesheet as Handler,
      makeRequest("GET", `/timesheets/${drafted.id}`, { token: employeeToken }),
      { id: drafted.id },
    );
    assert.equal(
      afterApproval.response.status,
      200,
      JSON.stringify(afterApproval.body),
    );
    assert.equal((afterApproval.body.data as TimesheetDto).status, "APPROVED");
  });
});

test("T51-07 listRequests, createRequest, getRequest, addMessage, cancelRequest and decideRequest coverage", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const employeeToken = await loginUser(employee);
    await seedPlacement(prisma, orgId, {
      employeeId: employee.id,
      supervisorId: tokens.SUPERVISOR.id,
    });
    const leaveType = await seedLeaveType(prisma, orgId);
    await seedOpeningBalance(prisma, {
      employeeId: employee.id,
      leaveTypeId: leaveType.id,
      createdBy: tokens.ADMIN.id,
    });

    for (const role of [
      "SUPER_ADMIN",
      "ADMIN",
      "SUPERVISOR",
      "EMPLOYEE",
    ] as const) {
      const listed = await invoke(
        listRequests as Handler,
        makeRequest("GET", "/requests", { token: tokens[role].token }),
      );
      assert.equal(
        listed.response.status,
        200,
        `${role}: ${JSON.stringify(listed.body)}`,
      );
      assertValid(validators.success.listRequests, listed.body, `listRequests ${role}`);
    }
    const employeeList = await invoke(
      listRequests as Handler,
      makeRequest("GET", "/requests", { token: employeeToken }),
    );
    assert.equal(employeeList.response.status, 200);
    assertValid(validators.success.listRequests, employeeList.body, "list employee");

    const viewerList = await invoke(
      listRequests as Handler,
      makeRequest("GET", "/requests", { token: tokens.VIEWER.token }),
    );
    assert.equal(viewerList.response.status, 403, JSON.stringify(viewerList.body));
    assertValid(validators.error, viewerList.body, "viewer list");
    assert.equal(viewerList.body.error?.code, "FORBIDDEN");

    for (const query of ["?limit=0", "?type=BOGUS", "?status=BOGUS"]) {
      const invalidList = await invoke(
        listRequests as Handler,
        makeRequest("GET", `/requests${query}`, { token: employeeToken }),
      );
      assert.equal(
        invalidList.response.status,
        400,
        `${query}: ${JSON.stringify(invalidList.body)}`,
      );
      assertValid(validators.error, invalidList.body, `invalid list ${query}`);
      assert.equal(invalidList.body.error?.code, "VALIDATION_FAILED");
    }

    const queryKey = randomUUID();
    const queryBody = {
      type: "ASK_PAYROLL_ADMIN",
      category: "SALARY",
      message: "Please check my payslip",
    };
    const queryCreated = await postRequest(employeeToken, queryBody, {
      idempotencyKey: queryKey,
    });
    assert.equal(
      queryCreated.response.status,
      200,
      JSON.stringify(queryCreated.body),
    );
    assertValid(validators.success.createRequest, queryCreated.body, "ask payroll");
    const queryRequest = queryCreated.body.data as RequestDto;
    assert.equal(queryRequest.type, "ASK_PAYROLL_ADMIN");
    assert.equal(queryRequest.status, "WAITING");
    assert.deepEqual(
      (queryRequest.messages ?? []).map((message) => message.body),
      ["Please check my payslip"],
    );

    const queryReplay = await postRequest(employeeToken, queryBody, {
      idempotencyKey: queryKey,
    });
    assert.equal(
      queryReplay.response.status,
      200,
      JSON.stringify(queryReplay.body),
    );
    assert.equal((queryReplay.body.data as RequestDto).id, queryRequest.id);
    assert.equal(
      await prisma.request.count({
        where: { requester_id: employee.id, type: "ASK_PAYROLL_ADMIN" },
      }),
      1,
      "createRequest replay creates one row",
    );

    const queryConflict = await postRequest(
      employeeToken,
      { ...queryBody, message: "Different body" },
      { idempotencyKey: queryKey },
    );
    assert.equal(
      queryConflict.response.status,
      409,
      JSON.stringify(queryConflict.body),
    );
    assertValid(validators.error, queryConflict.body, "idempotency conflict");
    assert.equal(queryConflict.body.error?.code, "IDEMPOTENCY_CONFLICT");

    for (const invalidBody of [{}, { type: "UNKNOWN" }, { type: "PAY_QUERY" }]) {
      const invalid = await postRequest(employeeToken, invalidBody);
      assert.equal(
        invalid.response.status,
        400,
        `${JSON.stringify(invalidBody)}: ${JSON.stringify(invalid.body)}`,
      );
      assertValid(validators.error, invalid.body, "invalid createRequest");
      assert.equal(invalid.body.error?.code, "VALIDATION_FAILED");
    }
    const forbiddenCreate = await postRequest(tokens.VIEWER.token, queryBody);
    assert.equal(
      forbiddenCreate.response.status,
      403,
      JSON.stringify(forbiddenCreate.body),
    );
    assertValid(validators.error, forbiddenCreate.body, "viewer create");
    assert.equal(forbiddenCreate.body.error?.code, "FORBIDDEN");
    const unauthCreate = await postRequest(undefined, queryBody);
    assert.equal(unauthCreate.response.status, 401);

    const got = await invoke(
      getRequest as Handler,
      makeRequest("GET", `/requests/${queryRequest.id}`, {
        token: employeeToken,
      }),
      { id: queryRequest.id },
    );
    assert.equal(got.response.status, 200, JSON.stringify(got.body));
    assertValid(validators.success.getRequest, got.body, "getRequest");
    assert.equal((got.body.data as RequestDto).id, queryRequest.id);

    const forbiddenGet = await invoke(
      getRequest as Handler,
      makeRequest("GET", `/requests/${queryRequest.id}`, {
        token: tokens.VIEWER.token,
      }),
      { id: queryRequest.id },
    );
    assert.equal(forbiddenGet.response.status, 403);
    assertValid(validators.error, forbiddenGet.body, "viewer get");
    assert.equal(forbiddenGet.body.error?.code, "FORBIDDEN");

    const invalidGet = await invoke(
      getRequest as Handler,
      makeRequest("GET", "/requests/not-a-uuid", { token: employeeToken }),
      { id: "not-a-uuid" },
    );
    assert.equal(invalidGet.response.status, 400);
    assertValid(validators.error, invalidGet.body, "invalid getRequest");
    assert.equal(invalidGet.body.error?.code, "VALIDATION_FAILED");

    const unknownGet = await invoke(
      getRequest as Handler,
      makeRequest("GET", `/requests/${randomUUID()}`, {
        token: employeeToken,
      }),
      { id: randomUUID() },
    );
    assert.equal(unknownGet.response.status, 404);
    assertValid(validators.error, unknownGet.body, "unknown getRequest");
    assert.equal(unknownGet.body.error?.code, "NOT_FOUND");

    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T51 Other ${otherOrgId}` },
    });
    const outsider = await createUser(prisma, otherOrgId, "ADMIN");
    const outsiderToken = await loginUser(outsider);
    const crossOrgGet = await invoke(
      getRequest as Handler,
      makeRequest("GET", `/requests/${queryRequest.id}`, {
        token: outsiderToken,
      }),
      { id: queryRequest.id },
    );
    assert.equal(crossOrgGet.response.status, 404);
    assertValid(validators.error, crossOrgGet.body, "cross-org get");
    assert.equal(crossOrgGet.body.error?.code, "NOT_FOUND");

    const messageKey = randomUUID();
    const messageBody = { body: "Any update?" };
    const messaged = await invoke(
      addMessage as Handler,
      makeRequest("POST", `/requests/${queryRequest.id}/messages`, {
        token: employeeToken,
        body: messageBody,
        idempotencyKey: messageKey,
      }),
      { id: queryRequest.id },
    );
    assert.equal(messaged.response.status, 200, JSON.stringify(messaged.body));
    assertValid(validators.success.addMessage, messaged.body, "addMessage");
    assert.equal((messaged.body.data as RequestDto).messages?.length, 2);

    const messageReplay = await invoke(
      addMessage as Handler,
      makeRequest("POST", `/requests/${queryRequest.id}/messages`, {
        token: employeeToken,
        body: messageBody,
        idempotencyKey: messageKey,
      }),
      { id: queryRequest.id },
    );
    assert.equal(
      messageReplay.response.status,
      200,
      JSON.stringify(messageReplay.body),
    );
    assert.equal((messageReplay.body.data as RequestDto).messages?.length, 2);
    assert.equal(
      await prisma.request_message.count({
        where: { request_id: queryRequest.id },
      }),
      2,
      "message replay does not duplicate the message",
    );

    for (const invalidMessage of [{}, { body: "   " }]) {
      const invalid = await invoke(
        addMessage as Handler,
        makeRequest("POST", `/requests/${queryRequest.id}/messages`, {
          token: employeeToken,
          body: invalidMessage,
          idempotencyKey: randomUUID(),
        }),
        { id: queryRequest.id },
      );
      assert.equal(
        invalid.response.status,
        400,
        `${JSON.stringify(invalidMessage)}: ${JSON.stringify(invalid.body)}`,
      );
      assertValid(validators.error, invalid.body, "invalid addMessage");
      assert.equal(invalid.body.error?.code, "VALIDATION_FAILED");
    }
    const viewerMessage = await invoke(
      addMessage as Handler,
      makeRequest("POST", `/requests/${queryRequest.id}/messages`, {
        token: tokens.VIEWER.token,
        body: messageBody,
        idempotencyKey: randomUUID(),
      }),
      { id: queryRequest.id },
    );
    assert.equal(viewerMessage.response.status, 403);
    assertValid(validators.error, viewerMessage.body, "viewer addMessage");
    assert.equal(viewerMessage.body.error?.code, "FORBIDDEN");

    const adminReplyKey = randomUUID();
    const adminReplyBody = { body: "Resolved, check now" };
    const replied = await invoke(
      addMessage as Handler,
      makeRequest("POST", `/requests/${queryRequest.id}/messages`, {
        token: tokens.ADMIN.token,
        body: adminReplyBody,
        idempotencyKey: adminReplyKey,
      }),
      { id: queryRequest.id },
    );
    assert.equal(replied.response.status, 200, JSON.stringify(replied.body));
    assertValid(validators.success.addMessage, replied.body, "admin addMessage");
    const repliedRequest = replied.body.data as RequestDto;
    assert.equal(repliedRequest.status, "ANSWERED");
    assert.equal(repliedRequest.messages?.length, 3);
    assert.equal(repliedRequest.messages?.[2]?.body, "Resolved, check now");

    const messageReplayAfter = await invoke(
      addMessage as Handler,
      makeRequest("POST", `/requests/${queryRequest.id}/messages`, {
        token: tokens.ADMIN.token,
        body: adminReplyBody,
        idempotencyKey: adminReplyKey,
      }),
      { id: queryRequest.id },
    );
    assert.equal(
      messageReplayAfter.response.status,
      200,
      JSON.stringify(messageReplayAfter.body),
    );
    assert.equal(
      await prisma.request_message.count({
        where: { request_id: queryRequest.id },
      }),
      3,
    );

    const leaveCreated = await createLeaveRequest(employeeToken, {
      type: "LEAVE",
      leaveTypeId: leaveType.id,
      fromDate: "2026-05-04",
      toDate: "2026-05-04",
      message: "Appointment",
    });
    assert.equal(
      leaveCreated.response.status,
      200,
      JSON.stringify(leaveCreated.body),
    );
    const leaveRequest = leaveCreated.body.data as RequestDto;

    for (const role of ["EMPLOYEE", "VIEWER"] as const) {
      const denied = await invoke(
        decideRequest as Handler,
        makeRequest("POST", `/requests/${leaveRequest.id}/decision`, {
          token: tokens[role].token,
          body: { decision: "APPROVE", version: 1 },
          idempotencyKey: randomUUID(),
        }),
        { id: leaveRequest.id },
      );
      assert.equal(
        denied.response.status,
        403,
        `${role}: ${JSON.stringify(denied.body)}`,
      );
      assertValid(validators.error, denied.body, `decide ${role}`);
      assert.equal(denied.body.error?.code, "FORBIDDEN");
    }
    for (const invalidDecision of [
      { decision: "MAYBE", version: 1 },
      { decision: "RETURN", version: 1 },
      { decision: "REJECT", version: 1, comment: "   " },
      { decision: "APPROVE" },
    ]) {
      const invalid = await invoke(
        decideRequest as Handler,
        makeRequest("POST", `/requests/${leaveRequest.id}/decision`, {
          token: tokens.ADMIN.token,
          body: invalidDecision,
          idempotencyKey: randomUUID(),
        }),
        { id: leaveRequest.id },
      );
      assert.equal(
        invalid.response.status,
        400,
        `${JSON.stringify(invalidDecision)}: ${JSON.stringify(invalid.body)}`,
      );
      assertValid(validators.error, invalid.body, "invalid decideRequest");
      assert.equal(invalid.body.error?.code, "VALIDATION_FAILED");
    }

    const decisionKey = randomUUID();
    const decisionBody = {
      decision: "APPROVE",
      comment: "Fine",
      version: 1,
    };
    const decided = await invoke(
      decideRequest as Handler,
      makeRequest("POST", `/requests/${leaveRequest.id}/decision`, {
        token: tokens.ADMIN.token,
        body: decisionBody,
        idempotencyKey: decisionKey,
      }),
      { id: leaveRequest.id },
    );
    assert.equal(decided.response.status, 200, JSON.stringify(decided.body));
    assertValid(validators.success.decideRequest, decided.body, "decideRequest");
    assert.equal((decided.body.data as RequestDto).status, "APPROVED");

    const decisionReplay = await invoke(
      decideRequest as Handler,
      makeRequest("POST", `/requests/${leaveRequest.id}/decision`, {
        token: tokens.ADMIN.token,
        body: decisionBody,
        idempotencyKey: decisionKey,
      }),
      { id: leaveRequest.id },
    );
    assert.equal(
      decisionReplay.response.status,
      200,
      JSON.stringify(decisionReplay.body),
    );
    assert.equal(
      await prisma.leave_ledger_entry.count({
        where: { request_id: leaveRequest.id, entry_type: "USAGE" },
      }),
      1,
    );

    const cancelTarget = await postRequest(employeeToken, {
      type: "PAY_QUERY",
      category: "ATTENDANCE",
      workDate: "2026-05-04",
      message: "Why is my leave not showing?",
    });
    assert.equal(
      cancelTarget.response.status,
      200,
      JSON.stringify(cancelTarget.body),
    );
    const cancelRequestRow = cancelTarget.body.data as RequestDto;

    const cancelKey = randomUUID();
    const cancelBody = { reason: "Resolved offline", version: 1 };
    const cancelled = await invoke(
      cancelRequest as Handler,
      makeRequest("POST", `/requests/${cancelRequestRow.id}/cancel`, {
        token: employeeToken,
        body: cancelBody,
        idempotencyKey: cancelKey,
      }),
      { id: cancelRequestRow.id },
    );
    assert.equal(cancelled.response.status, 200, JSON.stringify(cancelled.body));
    assertValid(validators.success.cancelRequest, cancelled.body, "cancelRequest");
    assert.equal((cancelled.body.data as RequestDto).status, "CANCELLED");

    const cancelledReplay = await invoke(
      cancelRequest as Handler,
      makeRequest("POST", `/requests/${cancelRequestRow.id}/cancel`, {
        token: employeeToken,
        body: cancelBody,
        idempotencyKey: cancelKey,
      }),
      { id: cancelRequestRow.id },
    );
    assert.equal(
      cancelledReplay.response.status,
      200,
      JSON.stringify(cancelledReplay.body),
    );
    assert.equal(
      await prisma.request_event.count({
        where: { request_id: cancelRequestRow.id, event_type: "CANCELLED" },
      }),
      1,
    );

    for (const invalidCancel of [{}, { reason: "No version" }, { reason: " ", version: 1 }]) {
      const invalid = await invoke(
        cancelRequest as Handler,
        makeRequest("POST", `/requests/${cancelRequestRow.id}/cancel`, {
          token: employeeToken,
          body: invalidCancel,
          idempotencyKey: randomUUID(),
        }),
        { id: cancelRequestRow.id },
      );
      assert.equal(
        invalid.response.status,
        400,
        `${JSON.stringify(invalidCancel)}: ${JSON.stringify(invalid.body)}`,
      );
      assertValid(validators.error, invalid.body, "invalid cancelRequest");
      assert.equal(invalid.body.error?.code, "VALIDATION_FAILED");
    }
    const viewerCancel = await invoke(
      cancelRequest as Handler,
      makeRequest("POST", `/requests/${cancelRequestRow.id}/cancel`, {
        token: tokens.VIEWER.token,
        body: cancelBody,
        idempotencyKey: randomUUID(),
      }),
      { id: cancelRequestRow.id },
    );
    assert.equal(viewerCancel.response.status, 403);
    assertValid(validators.error, viewerCancel.body, "viewer cancelRequest");
    assert.equal(viewerCancel.body.error?.code, "FORBIDDEN");

    const filtered = await invoke(
      listRequests as Handler,
      makeRequest("GET", "/requests?type=ASK_PAYROLL_ADMIN&status=ANSWERED", {
        token: employeeToken,
      }),
    );
    assert.equal(filtered.response.status, 200, JSON.stringify(filtered.body));
    assertValid(validators.success.listRequests, filtered.body, "filtered list");
    assert.deepEqual(
      (filtered.body.data as RequestDto[]).map((row) => row.id),
      [queryRequest.id],
    );
  });
});
