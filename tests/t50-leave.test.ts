import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test, { after } from "node:test";

import bcrypt from "bcryptjs";

import { POST as login } from "../src/app/api/mobile/v1/auth/login/route";
import { GET as getLeaveBalances } from "../src/app/api/mobile/v1/me/leave/balances/route";
import {
  GET as listLeaveTypes,
  POST as createLeaveType,
} from "../src/app/api/mobile/v1/leave-types/route";
import { PATCH as updateLeaveType } from "../src/app/api/mobile/v1/leave-types/[id]/route";
import { spendLeaveDays } from "../src/server/domain/leave/leaveService";
import type { Actor } from "../src/server/platform/auth";
import { createTargetPrisma } from "../src/server/platform/db";
import { DomainError } from "../src/server/platform/errors";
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

process.env.AUTH_SECRET ??= "t50-test-secret-0123456789abcdef";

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
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T50 tests",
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
  const name = `erp_t50_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
      data: { id: orgId, name: `T50 Organization ${orgId}` },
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
  const email = `t50-${id}@example.test`;
  const password = "Password123!";
  const name = fullName ?? `T50 ${role}`;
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

function actorFor(user: TestUser, orgId: string): Actor {
  return {
    id: user.id,
    orgId,
    role: user.role,
    status: "ACTIVE",
    fullName: user.fullName,
    scopes: [{ type: "ORG", id: null }],
  };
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
      getLeaveBalances: success("/me/leave/balances", "get"),
      listLeaveTypes: success("/leave-types", "get"),
      createLeaveType: success("/leave-types", "post"),
      updateLeaveType: success("/leave-types/{id}", "patch"),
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
    "x-forwarded-for": "203.0.113.47",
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

type LeaveTypeDto = {
  id: string;
  code: string;
  name: string;
  paid: boolean;
  billable: boolean;
  annualDays: number;
  active: boolean;
};

type LeaveBalanceDto = {
  leaveTypeId: string;
  name: string;
  balanceDays: number;
};

async function seedLeaveType(
  prisma: TestPrisma,
  orgId: string,
  input: {
    code: string;
    name: string;
    paid?: boolean;
    billable?: boolean;
    annualDays?: string;
    active?: boolean;
  },
) {
  return prisma.leave_type.create({
    data: {
      org_id: orgId,
      code: input.code,
      name: input.name,
      paid: input.paid ?? false,
      billable: input.billable ?? false,
      annual_days: input.annualDays ?? "0.00",
      active: input.active ?? true,
    },
  });
}

async function seedLedger(
  prisma: TestPrisma,
  input: {
    employeeId: string;
    leaveTypeId: string;
    entryType:
      | "OPENING"
      | "ACCRUAL"
      | "USAGE"
      | "ADJUSTMENT"
      | "CANCELLATION";
    daysDelta: string;
    effectiveDate?: string;
    createdBy: string;
  },
) {
  return prisma.leave_ledger_entry.create({
    data: {
      employee_id: input.employeeId,
      leave_type_id: input.leaveTypeId,
      entry_type: input.entryType,
      days_delta: input.daysDelta,
      effective_date: dateOnly(input.effectiveDate ?? "2026-01-01"),
      created_by: input.createdBy,
    },
  });
}

async function fetchBalances(
  token: string | undefined,
  query = "",
): Promise<ApiResult> {
  return invoke(
    getLeaveBalances as Handler,
    makeRequest("GET", `/me/leave/balances${query}`, { token }),
  );
}

async function postLeaveType(
  token: string | undefined,
  body: unknown,
  idempotencyKey = randomUUID(),
): Promise<ApiResult> {
  return invoke(
    createLeaveType as Handler,
    makeRequest("POST", "/leave-types", {
      token,
      body,
      idempotencyKey,
    }),
  );
}

async function patchLeaveType(
  token: string | undefined,
  id: string,
  body: unknown,
  idempotencyKey = randomUUID(),
): Promise<ApiResult> {
  return invoke(
    updateLeaveType as Handler,
    makeRequest("PATCH", `/leave-types/${id}`, {
      token,
      body,
      idempotencyKey,
    }),
    { id: id },
  );
}

async function fetchLeaveTypes(
  token: string | undefined,
  query = "",
): Promise<ApiResult> {
  return invoke(
    listLeaveTypes as Handler,
    makeRequest("GET", `/leave-types${query}`, { token }),
  );
}

test("T50-01 balance cannot be spent twice concurrently", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const employeeToken = await loginUser(employee);
    const leaveType = await seedLeaveType(prisma, orgId, {
      code: "CL",
      name: "Casual Leave",
    });
    await seedLedger(prisma, {
      employeeId: employee.id,
      leaveTypeId: leaveType.id,
      entryType: "OPENING",
      daysDelta: "3.00",
      createdBy: admin.id,
    });

    const actor = actorFor(employee, orgId);
    const spend = () =>
      prisma.$transaction((tx) =>
        spendLeaveDays(tx, actor, {
          employeeId: employee.id,
          leaveTypeId: leaveType.id,
          days: 2,
          effectiveDate: "2026-01-15",
          note: "concurrent spend",
        }),
      );

    const outcomes = await Promise.allSettled([spend(), spend()]);
    const fulfilled = outcomes.filter(
      (outcome) => outcome.status === "fulfilled",
    );
    const rejected = outcomes.filter(
      (outcome): outcome is PromiseRejectedResult =>
        outcome.status === "rejected",
    );
    assert.equal(
      fulfilled.length,
      1,
      `exactly one spend succeeds: ${JSON.stringify(
        outcomes.map((outcome) =>
          outcome.status === "fulfilled"
            ? { status: "ok", value: outcome.value }
            : { status: "error", message: String(outcome.reason) },
        ),
      )}`,
    );
    assert.equal(rejected.length, 1, "the second spend is refused");
    const reason: unknown = rejected[0]!.reason;
    assert.ok(
      reason instanceof DomainError,
      `expected a DomainError, got ${String(reason)}`,
    );
    assert.equal((reason as DomainError).code, "BUSINESS_RULE");
    assert.equal(
      (reason as DomainError).details?.code,
      "INSUFFICIENT_LEAVE_BALANCE",
    );

    const balances = await fetchBalances(employeeToken);
    assert.equal(balances.response.status, 200, JSON.stringify(balances.body));
    assertValid(
      validators.success.getLeaveBalances,
      balances.body,
      "getLeaveBalances after concurrent spend",
    );
    const rows = balances.body.data as LeaveBalanceDto[];
    const row = rows.find((entry) => entry.leaveTypeId === leaveType.id);
    assert.ok(row, "the leave type appears in the balances");
    assert.equal(row!.balanceDays, 1, "3 days minus one 2-day spend");

    const entries = await prisma.leave_ledger_entry.findMany({
      where: { employee_id: employee.id, leave_type_id: leaveType.id },
      orderBy: { id: "asc" },
    });
    assert.equal(entries.length, 2, "opening row plus exactly one USAGE row");
    const usages = entries.filter((entry) => entry.entry_type === "USAGE");
    assert.equal(usages.length, 1, "one USAGE row was appended");
    assert.equal(Number(usages[0]!.days_delta), -2);
    const ledgerSum = entries.reduce(
      (total, entry) => total + Number(entry.days_delta),
      0,
    );
    assert.equal(ledgerSum, 1, "balance equals the ledger sum");
  });
});

test("T50-02 leave types cover roles, validation, duplicates and replay", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    const { ADMIN, SUPER_ADMIN } = tokens;

    const key = randomUUID();
    const body = {
      code: "CL",
      name: "Casual Leave",
      paid: true,
      billable: false,
      annualDays: 12.5,
    };
    const created = await postLeaveType(ADMIN.token, body, key);
    assert.equal(created.response.status, 200, JSON.stringify(created.body));
    assertValid(
      validators.success.createLeaveType,
      created.body,
      "createLeaveType",
    );
    const first = created.body.data as LeaveTypeDto;
    assert.equal(first.code, "CL");
    assert.equal(first.name, "Casual Leave");
    assert.equal(first.paid, true);
    assert.equal(first.billable, false);
    assert.equal(first.annualDays, 12.5);
    assert.equal(first.active, true);
    assert.equal(
      await prisma.leave_type.count({ where: { org_id: orgId } }),
      1,
      "one leave type row",
    );
    assert.equal(
      await prisma.leave_ledger_entry.count({
        where: { leave_type_id: first.id },
      }),
      0,
      "creating a leave type writes no opening ledger row",
    );

    const replay = await postLeaveType(ADMIN.token, body, key);
    assert.equal(replay.response.status, 200, JSON.stringify(replay.body));
    assert.equal((replay.body.data as LeaveTypeDto).id, first.id);
    assert.equal(
      await prisma.leave_type.count({ where: { org_id: orgId } }),
      1,
      "replay does not create a second leave type",
    );

    const conflict = await postLeaveType(
      ADMIN.token,
      { ...body, name: "Different Name" },
      key,
    );
    assert.equal(conflict.response.status, 409, JSON.stringify(conflict.body));
    assertValid(validators.error, conflict.body, "idempotency conflict");
    assert.equal(conflict.body.error?.code, "IDEMPOTENCY_CONFLICT");

    const duplicate = await postLeaveType(ADMIN.token, body);
    assert.equal(duplicate.response.status, 409, JSON.stringify(duplicate.body));
    assertValid(validators.error, duplicate.body, "duplicate leave type");
    assert.equal(duplicate.body.error?.code, "DUPLICATE");

    const invalidBodies: Array<Record<string, unknown>> = [
      { code: "SL", name: "Sick Leave", paid: false, billable: false },
      {
        code: "SL",
        name: "Sick Leave",
        paid: "yes",
        billable: false,
        annualDays: 1,
      },
      {
        code: "SL",
        name: "Sick Leave",
        paid: false,
        billable: false,
        annualDays: -1,
      },
      {
        code: "SL",
        name: "Sick Leave",
        paid: false,
        billable: false,
        annualDays: 1.234,
      },
      {
        code: "   ",
        name: "Sick Leave",
        paid: false,
        billable: false,
        annualDays: 1,
      },
      { code: "SL", name: "", paid: false, billable: false, annualDays: 1 },
    ];
    for (const invalid of invalidBodies) {
      const result = await postLeaveType(ADMIN.token, invalid);
      assert.equal(
        result.response.status,
        400,
        `invalid body ${JSON.stringify(invalid)}: ${JSON.stringify(result.body)}`,
      );
      assertValid(validators.error, result.body, "invalid createLeaveType");
      assert.equal(result.body.error?.code, "VALIDATION_FAILED");
    }

    const forbiddenCreateRoles: TestRole[] = [
      "SUPERVISOR",
      "EMPLOYEE",
      "VIEWER",
    ];
    for (const role of forbiddenCreateRoles) {
      const denied = await postLeaveType(tokens[role].token, body);
      assert.equal(
        denied.response.status,
        403,
        `${role}: ${JSON.stringify(denied.body)}`,
      );
      assertValid(validators.error, denied.body, `createLeaveType ${role}`);
      assert.equal(denied.body.error?.code, "FORBIDDEN");
    }

    // Deleting an inactive type is not in the contract; deactivate through PATCH.
    const updated = await patchLeaveType(ADMIN.token, first.id, {
      name: "Casual Leave Updated",
      paid: false,
      active: false,
    });
    assert.equal(updated.response.status, 200, JSON.stringify(updated.body));
    assertValid(
      validators.success.updateLeaveType,
      updated.body,
      "updateLeaveType",
    );
    const afterUpdate = updated.body.data as LeaveTypeDto;
    assert.equal(afterUpdate.id, first.id);
    assert.equal(afterUpdate.name, "Casual Leave Updated");
    assert.equal(afterUpdate.paid, false);
    assert.equal(afterUpdate.active, false);
    assert.equal(afterUpdate.annualDays, 12.5, "untouched fields are kept");

    // Replay uses the same key as the first update: call again with that key.
    const updateKey = randomUUID();
    const patched = await patchLeaveType(
      SUPER_ADMIN.token,
      first.id,
      { billable: true },
      updateKey,
    );
    assert.equal(patched.response.status, 200, JSON.stringify(patched.body));
    const patchReplay = await patchLeaveType(
      SUPER_ADMIN.token,
      first.id,
      { billable: true },
      updateKey,
    );
    assert.equal(patchReplay.response.status, 200, JSON.stringify(patchReplay.body));
    assert.equal(
      (patchReplay.body.data as LeaveTypeDto).billable,
      true,
      "replay returns the stored result",
    );

    for (const invalid of [{}, { annualDays: -1 }, { annualDays: 1.234 }]) {
      const result = await patchLeaveType(ADMIN.token, first.id, invalid);
      assert.equal(
        result.response.status,
        400,
        `invalid patch ${JSON.stringify(invalid)}: ${JSON.stringify(result.body)}`,
      );
      assertValid(validators.error, result.body, "invalid updateLeaveType");
    }

    for (const role of forbiddenCreateRoles) {
      const denied = await patchLeaveType(tokens[role].token, first.id, {
        name: "Nope",
      });
      assert.equal(
        denied.response.status,
        403,
        `${role}: ${JSON.stringify(denied.body)}`,
      );
      assert.equal(denied.body.error?.code, "FORBIDDEN");
    }

    const unknown = await patchLeaveType(ADMIN.token, randomUUID(), {
      name: "Missing",
    });
    assert.equal(unknown.response.status, 404, JSON.stringify(unknown.body));
    assert.equal(unknown.body.error?.code, "NOT_FOUND");

    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T50 Other ${otherOrgId}` },
    });
    const otherAdmin = await createUser(prisma, otherOrgId, "ADMIN");
    const otherToken = await loginUser(otherAdmin);
    const crossOrg = await patchLeaveType(otherToken, first.id, {
      name: "Cross Org",
    });
    assert.equal(crossOrg.response.status, 404, JSON.stringify(crossOrg.body));

    const second = await postLeaveType(ADMIN.token, {
      code: "SL",
      name: "Sick Leave",
      paid: true,
      billable: false,
      annualDays: 8,
    });
    assert.equal(second.response.status, 200, JSON.stringify(second.body));
    const duplicateUpdate = await patchLeaveType(ADMIN.token, first.id, {
      code: "SL",
    });
    assert.equal(
      duplicateUpdate.response.status,
      409,
      JSON.stringify(duplicateUpdate.body),
    );
    assert.equal(duplicateUpdate.body.error?.code, "DUPLICATE");

    for (const role of ROLES) {
      const listed = await fetchLeaveTypes(tokens[role].token);
      assert.equal(
        listed.response.status,
        200,
        `${role}: ${JSON.stringify(listed.body)}`,
      );
      assertValid(
        validators.success.listLeaveTypes,
        listed.body,
        `listLeaveTypes ${role}`,
      );
      const rows = listed.body.data as LeaveTypeDto[];
      assert.equal(rows.length, 2);
      assert.ok(rows.some((row) => row.active === false), "inactive type is listed");
    }
    const unauthCreate = await postLeaveType(undefined, body);
    assert.equal(unauthCreate.response.status, 401);
    const unauthUpdate = await patchLeaveType(
      undefined,
      first.id,
      { name: "No" },
      randomUUID(),
    );
    assert.equal(unauthUpdate.response.status, 401);
  });
});

test("T50-03 balances are the ledger sum, paginated and self-scoped", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const tokens = await createTokens(prisma, orgId);
    const admin = tokens.ADMIN;
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const employeeToken = await loginUser(employee);
    const colleague = await createUser(prisma, orgId, "EMPLOYEE");
    await loginUser(colleague);

    const casual = await seedLeaveType(prisma, orgId, {
      code: "CL",
      name: "Casual Leave",
      paid: true,
      annualDays: "12.00",
    });
    const sick = await seedLeaveType(prisma, orgId, {
      code: "SL",
      name: "Sick Leave",
      paid: true,
      annualDays: "8.00",
    });
    const old = await seedLeaveType(prisma, orgId, {
      code: "OL",
      name: "Old Leave",
      active: false,
    });

    await seedLedger(prisma, {
      employeeId: employee.id,
      leaveTypeId: casual.id,
      entryType: "OPENING",
      daysDelta: "4.00",
      createdBy: admin.id,
    });
    await seedLedger(prisma, {
      employeeId: employee.id,
      leaveTypeId: casual.id,
      entryType: "USAGE",
      daysDelta: "-1.50",
      createdBy: admin.id,
    });
    await seedLedger(prisma, {
      employeeId: employee.id,
      leaveTypeId: casual.id,
      entryType: "ADJUSTMENT",
      daysDelta: "0.25",
      createdBy: admin.id,
    });
    await seedLedger(prisma, {
      employeeId: employee.id,
      leaveTypeId: casual.id,
      entryType: "CANCELLATION",
      daysDelta: "1.00",
      createdBy: admin.id,
    });
    await seedLedger(prisma, {
      employeeId: employee.id,
      leaveTypeId: sick.id,
      entryType: "ACCRUAL",
      daysDelta: "2.00",
      createdBy: admin.id,
    });
    await seedLedger(prisma, {
      employeeId: employee.id,
      leaveTypeId: sick.id,
      entryType: "USAGE",
      daysDelta: "-0.50",
      createdBy: admin.id,
    });
    // Inactive type and another employee's ledger must not leak into the rows.
    await seedLedger(prisma, {
      employeeId: employee.id,
      leaveTypeId: old.id,
      entryType: "OPENING",
      daysDelta: "5.00",
      createdBy: admin.id,
    });
    await seedLedger(prisma, {
      employeeId: colleague.id,
      leaveTypeId: casual.id,
      entryType: "OPENING",
      daysDelta: "10.00",
      createdBy: admin.id,
    });

    const balances = await fetchBalances(employeeToken);
    assert.equal(balances.response.status, 200, JSON.stringify(balances.body));
    assertValid(
      validators.success.getLeaveBalances,
      balances.body,
      "getLeaveBalances",
    );
    const rows = balances.body.data as LeaveBalanceDto[];
    assert.deepEqual(
      rows.map((row) => ({ id: row.leaveTypeId, name: row.name, days: row.balanceDays })),
      [
        { id: casual.id, name: "Casual Leave", days: 3.75 },
        { id: sick.id, name: "Sick Leave", days: 1.5 },
      ],
      "active types only, own ledger only, exact centi-day sums",
    );

    // A type with no ledger rows still appears with zero balance.
    const medical = await seedLeaveType(prisma, orgId, {
      code: "ML",
      name: "Medical Leave",
      annualDays: "5.00",
    });
    const withZero = await fetchBalances(employeeToken);
    assert.equal(withZero.response.status, 200);
    const zeroRows = withZero.body.data as LeaveBalanceDto[];
    const zeroRow = zeroRows.find((row) => row.name === "Medical Leave");
    assert.ok(zeroRow, "a new type is listed with its zero ledger balance");
    assert.equal(zeroRow!.balanceDays, 0);

    const pageOne = await fetchBalances(employeeToken, "?limit=1");
    assert.equal(pageOne.response.status, 200, JSON.stringify(pageOne.body));
    assertValid(
      validators.success.getLeaveBalances,
      pageOne.body,
      "getLeaveBalances page 1",
    );
    const firstPage = pageOne.body.data as LeaveBalanceDto[];
    assert.equal(firstPage.length, 1);
    assert.equal(firstPage[0]!.leaveTypeId, casual.id);
    assert.equal(pageOne.body.meta?.hasMore, true);
    assert.ok(pageOne.body.meta?.nextCursor);
    const pageTwo = await fetchBalances(
      employeeToken,
      `?limit=1&cursor=${encodeURIComponent(pageOne.body.meta!.nextCursor!)}`,
    );
    assert.equal(pageTwo.response.status, 200, JSON.stringify(pageTwo.body));
    assertValid(
      validators.success.getLeaveBalances,
      pageTwo.body,
      "getLeaveBalances page 2",
    );
    const secondPage = pageTwo.body.data as LeaveBalanceDto[];
    assert.equal(secondPage.length, 1);
    assert.equal(secondPage[0]!.leaveTypeId, medical.id);
    assert.equal(pageTwo.body.meta?.hasMore, true);

    for (const role of ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"] as const) {
      const denied = await fetchBalances(tokens[role].token);
      assert.equal(
        denied.response.status,
        403,
        `${role}: ${JSON.stringify(denied.body)}`,
      );
      assertValid(validators.error, denied.body, `balances ${role}`);
      assert.equal(denied.body.error?.code, "FORBIDDEN");
    }
    const unauth = await fetchBalances(undefined);
    assert.equal(unauth.response.status, 401);

    const badLimit = await fetchBalances(employeeToken, "?limit=0");
    assert.equal(badLimit.response.status, 400);
    assert.equal(badLimit.body.error?.code, "VALIDATION_FAILED");
    const badCursor = await fetchBalances(employeeToken, "?cursor=not-a-cursor");
    assert.equal(badCursor.response.status, 400);
    assert.equal(badCursor.body.error?.code, "VALIDATION_FAILED");

    // Cross-organisation scope: another org's types and ledgers are invisible.
    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T50 Other ${otherOrgId}` },
    });
    const otherAdmin = await createUser(prisma, otherOrgId, "ADMIN");
    const otherEmployee = await createUser(prisma, otherOrgId, "EMPLOYEE");
    const otherToken = await loginUser(otherEmployee);
    const otherType = await seedLeaveType(prisma, otherOrgId, {
      code: "CL",
      name: "Other Org Casual",
    });
    await seedLedger(prisma, {
      employeeId: otherEmployee.id,
      leaveTypeId: otherType.id,
      entryType: "OPENING",
      daysDelta: "7.00",
      createdBy: otherAdmin.id,
    });
    const otherBalances = await fetchBalances(otherToken);
    assert.equal(
      otherBalances.response.status,
      200,
      JSON.stringify(otherBalances.body),
    );
    const otherRows = otherBalances.body.data as LeaveBalanceDto[];
    assert.equal(otherRows.length, 1);
    assert.equal(otherRows[0]!.leaveTypeId, otherType.id);
    assert.equal(otherRows[0]!.balanceDays, 7);

    const typesPage = await fetchLeaveTypes(tokens.VIEWER.token, "?limit=1");
    assert.equal(typesPage.response.status, 200, JSON.stringify(typesPage.body));
    assertValid(
      validators.success.listLeaveTypes,
      typesPage.body,
      "listLeaveTypes page",
    );
    const typesFirst = typesPage.body.data as LeaveTypeDto[];
    assert.equal(typesFirst.length, 1);
    assert.equal(typesFirst[0]!.code, "CL");
    assert.equal(typesPage.body.meta?.hasMore, true);
    assert.ok(typesPage.body.meta?.nextCursor);
    const next = await fetchLeaveTypes(
      tokens.VIEWER.token,
      `?limit=1&cursor=${encodeURIComponent(typesPage.body.meta!.nextCursor!)}`,
    );
    assert.equal(next.response.status, 200, JSON.stringify(next.body));
    assert.equal((next.body.data as LeaveTypeDto[])[0]!.code, "ML");

    const badTypesLimit = await fetchLeaveTypes(tokens.VIEWER.token, "?limit=0");
    assert.equal(badTypesLimit.response.status, 400);
    const badTypesCursor = await fetchLeaveTypes(
      tokens.VIEWER.token,
      "?cursor=zzz",
    );
    assert.equal(badTypesCursor.response.status, 400);
    const unauthTypes = await fetchLeaveTypes(undefined);
    assert.equal(unauthTypes.response.status, 401);
  });
});

test("T50-04 overdraft refused and half days stay exact", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const employeeToken = await loginUser(employee);
    const leaveType = await seedLeaveType(prisma, orgId, {
      code: "CL",
      name: "Casual Leave",
    });
    await seedLedger(prisma, {
      employeeId: employee.id,
      leaveTypeId: leaveType.id,
      entryType: "OPENING",
      daysDelta: "3.00",
      createdBy: admin.id,
    });
    const actor = actorFor(employee, orgId);

    await assert.rejects(
      () =>
        prisma.$transaction((tx) =>
          spendLeaveDays(tx, actor, {
            employeeId: employee.id,
            leaveTypeId: leaveType.id,
            days: 3.5,
            effectiveDate: "2026-02-10",
          }),
        ),
      (error: unknown) => {
        assert.ok(error instanceof DomainError, String(error));
        assert.equal((error as DomainError).code, "BUSINESS_RULE");
        assert.equal(
          (error as DomainError).details?.code,
          "INSUFFICIENT_LEAVE_BALANCE",
        );
        assert.equal((error as DomainError).details?.availableDays, 3);
        assert.equal((error as DomainError).details?.requestedDays, 3.5);
        return true;
      },
    );
    assert.equal(
      await prisma.leave_ledger_entry.count({
        where: { employee_id: employee.id },
      }),
      1,
      "a refused spend writes no ledger row",
    );

    const spent = await prisma.$transaction((tx) =>
      spendLeaveDays(tx, actor, {
        employeeId: employee.id,
        leaveTypeId: leaveType.id,
        days: 2.5,
        effectiveDate: "2026-02-11",
        note: "half-day spend",
      }),
    );
    assert.equal(spent.leaveTypeId, leaveType.id);
    assert.equal(spent.balanceDays, 0.5);

    const balances = await fetchBalances(employeeToken);
    assert.equal(balances.response.status, 200, JSON.stringify(balances.body));
    const row = (balances.body.data as LeaveBalanceDto[]).find(
      (entry) => entry.leaveTypeId === leaveType.id,
    );
    assert.ok(row);
    assert.equal(row!.balanceDays, 0.5, "2.5 days spent from 3 leaves 0.5");

    const ledger = await prisma.leave_ledger_entry.findMany({
      where: { employee_id: employee.id },
      orderBy: { effective_date: "asc" },
    });
    assert.equal(ledger.length, 2);
    assert.equal(ledger[1]!.entry_type, "USAGE");
    assert.equal(Number(ledger[1]!.days_delta), -2.5);
    assert.equal(
      ledger[0]!.effective_date.toISOString().slice(0, 10),
      "2026-01-01",
    );
    assert.equal(
      ledger[1]!.effective_date.toISOString().slice(0, 10),
      "2026-02-11",
    );
    assert.equal(ledger[1]!.note, "half-day spend");
    assert.equal(ledger[1]!.created_by, employee.id);
  });
});
