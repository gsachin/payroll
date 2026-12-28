import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test, { after } from "node:test";

import bcrypt from "bcryptjs";

import { GET as getPolicy, POST as createPolicyVersion } from "../src/app/api/mobile/v1/policy/route";
import {
  GET as getOrganization,
  PATCH as updateOrganization,
} from "../src/app/api/mobile/v1/organization/route";
import { GET as listAuditLog } from "../src/app/api/mobile/v1/audit-log/route";
import { POST as setPin } from "../src/app/api/mobile/v1/me/step-up/pin/route";
import { POST as stepUpVerify } from "../src/app/api/mobile/v1/me/step-up/verify/route";
import { POST as login } from "../src/app/api/mobile/v1/auth/login/route";
import { resolveEffectivePolicy } from "../src/server/domain/policy/policyService";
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

process.env.AUTH_SECRET ??= "t15-test-secret-0123456789abcdef";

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
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T15 tests",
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
  const name = `erp_t15_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
      data: { id: orgId, name: `T15 Organization ${orgId}` },
    });
    return await fn({ prisma, orgId });
  } finally {
    await disconnectTargetPrisma();
    process.env.TARGET_DATABASE_URL = previousUrl;
    await prisma.$disconnect();
    dropDatabase(db.name);
  }
}

after(async () => {
  await disconnectTargetPrisma();
});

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
      getPolicy: success("/policy", "get"),
      createPolicyVersion: success("/policy", "post"),
      getOrganization: success("/organization", "get"),
      updateOrganization: success("/organization", "patch"),
      listAuditLog: success("/audit-log", "get"),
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
    `${label} does not match openapi.yaml:\n${JSON.stringify(validator.errors, null, 2)}\nresponse=${JSON.stringify(value, null, 2)}`,
  );
}

type TestUser = {
  id: string;
  email: string;
  password: string;
};

async function createUser(
  prisma: TestPrisma,
  orgId: string,
  options: { role?: TestRole; fullName?: string; password?: string } = {},
): Promise<TestUser> {
  const id = randomUUID();
  const email = `t15-${id}@example.test`;
  const password = options.password ?? "Password123!";
  await prisma.user_account.create({
    data: {
      id,
      org_id: orgId,
      role: options.role ?? "ADMIN",
      full_name: options.fullName ?? "T15 User",
      email,
      password_hash: await bcrypt.hash(password, 4),
      status: "ACTIVE",
    },
  });
  await prisma.$executeRaw`
    INSERT INTO user_scope (user_id, scope_type, scope_id)
    VALUES (${id}::uuid, 'ORG', NULL)
  `;
  return { id, email, password };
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

async function invoke(handler: Handler, request: Request) {
  const response = await handler(request);
  const body = (await response.json()) as Record<string, unknown> & {
    data?: unknown;
    error?: { code?: string; message?: string; details?: Record<string, unknown> };
  };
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
  assert.equal(result.response.status, 200);
  const tokens = result.body.data as { accessToken: string };
  return tokens.accessToken;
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
  resourceId: string,
  pin = "1234",
): Promise<string> {
  const result = await invoke(
    stepUpVerify as Handler,
    makeRequest("POST", "/me/step-up/verify", {
      token,
      body: { action, resourceId, pin },
    }),
  );
  assert.equal(
    result.response.status,
    200,
    `stepUpVerify failed: ${JSON.stringify(result.body)}`,
  );
  const data = result.body.data as { grant: string };
  return data.grant;
}

async function createProject(
  prisma: TestPrisma,
  orgId: string,
): Promise<{ id: string; name: string }> {
  const id = randomUUID();
  const name = `T15 Internal ${id}`;
  await prisma.project.create({
    data: {
      id,
      org_id: orgId,
      kind: "INTERNAL",
      name,
      status: "ACTIVE",
      start_date: new Date("2020-01-01T00:00:00.000Z"),
    },
  });
  return { id, name };
}

type PolicyBody = {
  data: {
    versionNo?: number;
    projectId?: string;
    effectiveFrom: string;
    rules: Record<string, unknown>;
  };
};

const ORG_POLICY_V1 = {
  effectiveFrom: "2020-01-01",
  rules: {
    payDayFractions: {
      HOLIDAY: { numerator: 1, denominator: 1 },
    },
    customNote: "v1",
  },
};

const ORG_POLICY_V2 = {
  effectiveFrom: "2021-01-01",
  rules: {
    payDayFractions: {
      ABSENT: { numerator: 0, denominator: 1 },
    },
    customNote: "v2",
  },
};

test("T15-01 old pay snapshot unchanged after a new policy version", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, { role: "ADMIN" });
    const token = await loginUser(admin);
    await enrollPin(token);

    const grantV1 = await issuePinGrant(token, "createPolicyVersion", orgId);
    const v1Result = await invoke(
      createPolicyVersion as Handler,
      makeRequest("POST", "/policy", {
        token,
        idempotencyKey: randomUUID(),
        stepUpGrant: grantV1,
        body: ORG_POLICY_V1,
      }),
    );
    assert.equal(v1Result.response.status, 200);
    assertValid(validators.success.createPolicyVersion, v1Result.body, "policy v1");
    const v1 = (v1Result.body as PolicyBody).data;
    assert.equal(v1.versionNo, 1);
    assert.equal(v1.effectiveFrom, "2020-01-01");
    assert.deepEqual(v1.rules.payDayFractions, {
      PRESENT: { numerator: 1, denominator: 1 },
      WFH: { numerator: 1, denominator: 1 },
      HALF_DAY: { numerator: 1, denominator: 2 },
      ABSENT: { numerator: 0, denominator: 1 },
      LEAVE: { numerator: 0, denominator: 1 },
      HOLIDAY: { numerator: 1, denominator: 1 },
      WEEKLY_OFF: { numerator: 0, denominator: 1 },
    });
    assert.equal(v1.rules.customNote, "v1");

    const snapshot = JSON.parse(JSON.stringify({ versionNo: 1, rules: v1.rules }));
    const payRun = await prisma.pay_run.create({
      data: {
        org_id: orgId,
        period_start: new Date("2026-11-01T00:00:00.000Z"),
        period_end: new Date("2026-11-30T00:00:00.000Z"),
        status: "DRAFT",
        policy_snapshot: snapshot,
      },
    });
    const beforeSnapshot = await prisma.pay_run.findUniqueOrThrow({
      where: { id: payRun.id },
    });

    const grantV2 = await issuePinGrant(token, "createPolicyVersion", orgId);
    const v2Result = await invoke(
      createPolicyVersion as Handler,
      makeRequest("POST", "/policy", {
        token,
        idempotencyKey: randomUUID(),
        stepUpGrant: grantV2,
        body: ORG_POLICY_V2,
      }),
    );
    assert.equal(v2Result.response.status, 200);
    assertValid(validators.success.createPolicyVersion, v2Result.body, "policy v2");
    const v2 = (v2Result.body as PolicyBody).data;
    assert.equal(v2.versionNo, 2);
    assert.equal(v2.rules.customNote, "v2");
    assert.deepEqual(v2.rules.payDayFractions, {
      PRESENT: { numerator: 1, denominator: 1 },
      WFH: { numerator: 1, denominator: 1 },
      HALF_DAY: { numerator: 1, denominator: 2 },
      ABSENT: { numerator: 0, denominator: 1 },
      LEAVE: { numerator: 0, denominator: 1 },
      HOLIDAY: { numerator: 0, denominator: 1 },
      WEEKLY_OFF: { numerator: 0, denominator: 1 },
    });

    const stored = await prisma.policy_config.findMany({
      where: { org_id: orgId, project_id: null },
      orderBy: { version_no: "asc" },
    });
    assert.equal(stored.length, 2);
    assert.equal(stored[0]?.version_no, 1);
    assert.deepEqual(stored[0]?.rules, v1.rules);
    assert.equal(stored[1]?.version_no, 2);

    const afterSnapshot = await prisma.pay_run.findUniqueOrThrow({
      where: { id: payRun.id },
    });
    assert.deepEqual(afterSnapshot.policy_snapshot, beforeSnapshot.policy_snapshot);

    const current = await invoke(
      getPolicy as Handler,
      makeRequest("GET", "/policy", { token }),
    );
    assert.equal(current.response.status, 200);
    assertValid(validators.success.getPolicy, current.body, "policy current");
    const currentData = (current.body as PolicyBody).data;
    assert.equal(currentData.versionNo, 2);
    assert.equal(currentData.rules.customNote, "v2");

    const futureGrant = await issuePinGrant(token, "createPolicyVersion", orgId);
    const futureResult = await invoke(
      createPolicyVersion as Handler,
      makeRequest("POST", "/policy", {
        token,
        idempotencyKey: randomUUID(),
        stepUpGrant: futureGrant,
        body: {
          effectiveFrom: "2999-01-01",
          rules: { customNote: "far-future" },
        },
      }),
    );
    assert.equal(futureResult.response.status, 200);
    const futurePolicy = (futureResult.body as PolicyBody).data;
    assert.equal(futurePolicy.versionNo, 3);

    const stillCurrent = await invoke(
      getPolicy as Handler,
      makeRequest("GET", "/policy", { token }),
    );
    assert.equal(
      ((stillCurrent.body as PolicyBody).data).versionNo,
      2,
      "future effective policy is not effective today",
    );

    const project = await createProject(prisma, orgId);
    const projectGrant = await issuePinGrant(
      token,
      "createPolicyVersion",
      project.id,
    );
    const projectResult = await invoke(
      createPolicyVersion as Handler,
      makeRequest("POST", "/policy", {
        token,
        idempotencyKey: randomUUID(),
        stepUpGrant: projectGrant,
        body: {
          projectId: project.id,
          effectiveFrom: "2020-06-01",
          rules: {
            billDayFractions: { HOLIDAY: { numerator: 1, denominator: 1 } },
            customNote: "project",
          },
        },
      }),
    );
    assert.equal(projectResult.response.status, 200);
    assertValid(
      validators.success.createPolicyVersion,
      projectResult.body,
      "project policy",
    );
    const projectPolicy = (projectResult.body as PolicyBody).data;
    assert.equal(projectPolicy.versionNo, 1);
    assert.equal(projectPolicy.projectId, project.id);

    const effectiveProject = await invoke(
      getPolicy as Handler,
      makeRequest("GET", `/policy?projectId=${project.id}`, { token }),
    );
    assert.equal(effectiveProject.response.status, 200);
    assertValid(
      validators.success.getPolicy,
      effectiveProject.body,
      "project policy effective",
    );
    const effectiveProjectData = (effectiveProject.body as PolicyBody).data;
    assert.equal(effectiveProjectData.projectId, project.id);
    assert.equal(effectiveProjectData.versionNo, 1);
    assert.equal(effectiveProjectData.rules.customNote, "project");
    assert.deepEqual(effectiveProjectData.rules.billDayFractions, {
      PRESENT: { numerator: 1, denominator: 1 },
      WFH: { numerator: 1, denominator: 1 },
      HALF_DAY: { numerator: 1, denominator: 2 },
      ABSENT: { numerator: 0, denominator: 1 },
      LEAVE: { numerator: 0, denominator: 1 },
      HOLIDAY: { numerator: 1, denominator: 1 },
      WEEKLY_OFF: { numerator: 0, denominator: 1 },
    });
    assert.deepEqual(
      effectiveProjectData.rules.payDayFractions,
      v2.rules.payDayFractions,
      "project override keeps org default pay fractions",
    );

    const historical = await resolveEffectivePolicy(prisma, orgId, {
      onDate: new Date("2020-07-01T00:00:00.000Z"),
    });
    assert.equal(historical.versionNo, 1);
    assert.equal(historical.rules.customNote, "v1");

    const projectOverOrg = await resolveEffectivePolicy(prisma, orgId, {
      projectId: project.id,
      onDate: new Date("2026-12-27T00:00:00.000Z"),
    });
    assert.equal(projectOverOrg.projectId, project.id);
    assert.equal(projectOverOrg.rules.customNote, "project");
  });
});

test("T15-02 non-admin cannot write", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    for (const role of ["SUPERVISOR", "EMPLOYEE", "VIEWER"] as const) {
      const user = await createUser(prisma, orgId, { role });
      const token = await loginUser(user);

      const policy = await invoke(
        createPolicyVersion as Handler,
        makeRequest("POST", "/policy", {
          token,
          idempotencyKey: randomUUID(),
          stepUpGrant: "not-a-valid-grant",
          body: ORG_POLICY_V1,
        }),
      );
      assert.equal(policy.response.status, 403, `${role} cannot create policy`);
      assertValid(validators.error, policy.body, `${role} createPolicyVersion`);
      assert.equal(policy.body.error?.code, "FORBIDDEN");

      const org = await invoke(
        updateOrganization as Handler,
        makeRequest("PATCH", "/organization", {
          token,
          idempotencyKey: randomUUID(),
          body: { name: "Changed", version: 1 },
        }),
      );
      assert.equal(org.response.status, 403, `${role} cannot update org`);
      assertValid(validators.error, org.body, `${role} updateOrganization`);
      assert.equal(org.body.error?.code, "FORBIDDEN");
    }

    assert.equal(
      await prisma.policy_config.count({ where: { org_id: orgId } }),
      0,
    );
    const unchanged = await prisma.organization.findUniqueOrThrow({
      where: { id: orgId },
    });
    assert.equal(unchanged.version, 1);
  });
});

test("getPolicy denies non-admin roles and invalid project ids", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    for (const role of ROLES) {
      const user = await createUser(prisma, orgId, { role });
      const token = await loginUser(user);
      const result = await invoke(
        getPolicy as Handler,
        makeRequest("GET", "/policy", { token }),
      );
      if (role === "SUPER_ADMIN" || role === "ADMIN") {
        assert.equal(result.response.status, 200);
        assertValid(validators.success.getPolicy, result.body, `getPolicy ${role}`);
        const data = (result.body as PolicyBody).data;
        assert.equal(data.versionNo, 0);
        assert.equal(data.projectId, undefined);
      } else {
        assert.equal(result.response.status, 403);
        assertValid(validators.error, result.body, `getPolicy forbidden ${role}`);
        assert.equal(result.body.error?.code, "FORBIDDEN");
      }
    }

    const admin = await createUser(prisma, orgId, { role: "ADMIN" });
    const token = await loginUser(admin);
    const badProject = await invoke(
      getPolicy as Handler,
      makeRequest("GET", "/policy?projectId=not-a-uuid", { token }),
    );
    assert.equal(badProject.response.status, 400);
    assertValid(validators.error, badProject.body, "getPolicy bad project");
    assert.equal(badProject.body.error?.code, "VALIDATION_FAILED");

    const unauth = await invoke(
      getPolicy as Handler,
      makeRequest("GET", "/policy"),
    );
    assert.equal(unauth.response.status, 401);
    assert.equal(unauth.body.error?.code, "UNAUTHENTICATED");
  });
});

test("createPolicyVersion requires step-up, validates input, scopes organisations and replays idempotently", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, { role: "ADMIN" });
    const token = await loginUser(admin);
    await enrollPin(token);

    const key = randomUUID();
    const grant = await issuePinGrant(token, "createPolicyVersion", orgId);
    const created = await invoke(
      createPolicyVersion as Handler,
      makeRequest("POST", "/policy", {
        token,
        idempotencyKey: key,
        stepUpGrant: grant,
        body: ORG_POLICY_V1,
      }),
    );
    assert.equal(created.response.status, 200);
    assertValid(validators.success.createPolicyVersion, created.body, "create policy");

    const replayed = await invoke(
      createPolicyVersion as Handler,
      makeRequest("POST", "/policy", {
        token,
        idempotencyKey: key,
        stepUpGrant: grant,
        body: ORG_POLICY_V1,
      }),
    );
    assert.equal(replayed.response.status, 200);
    assert.deepEqual(replayed.body, created.body);
    assert.equal(
      await prisma.policy_config.count({ where: { org_id: orgId } }),
      1,
      "replay writes one policy row",
    );

    const conflict = await invoke(
      createPolicyVersion as Handler,
      makeRequest("POST", "/policy", {
        token,
        idempotencyKey: key,
        stepUpGrant: grant,
        body: ORG_POLICY_V2,
      }),
    );
    assert.equal(conflict.response.status, 409);
    assertValid(validators.error, conflict.body, "idempotency conflict");
    assert.equal(conflict.body.error?.code, "IDEMPOTENCY_CONFLICT");

    const missingKey = await invoke(
      createPolicyVersion as Handler,
      makeRequest("POST", "/policy", {
        token,
        stepUpGrant: grant,
        body: ORG_POLICY_V1,
      }),
    );
    assert.equal(missingKey.response.status, 400);
    assert.equal(missingKey.body.error?.code, "VALIDATION_FAILED");

    const missingGrant = await invoke(
      createPolicyVersion as Handler,
      makeRequest("POST", "/policy", {
        token,
        idempotencyKey: randomUUID(),
        body: ORG_POLICY_V2,
      }),
    );
    assert.equal(missingGrant.response.status, 412);
    assertValid(validators.error, missingGrant.body, "missing step-up");
    assert.equal(missingGrant.body.error?.code, "STEP_UP_REQUIRED");

    const invalidGrant = await invoke(
      createPolicyVersion as Handler,
      makeRequest("POST", "/policy", {
        token,
        idempotencyKey: randomUUID(),
        stepUpGrant: "unknown-grant",
        body: ORG_POLICY_V2,
      }),
    );
    assert.equal(invalidGrant.response.status, 412);
    assert.equal(invalidGrant.body.error?.code, "STEP_UP_INVALID");

    const reusedGrant = await invoke(
      createPolicyVersion as Handler,
      makeRequest("POST", "/policy", {
        token,
        idempotencyKey: randomUUID(),
        stepUpGrant: grant,
        body: ORG_POLICY_V2,
      }),
    );
    assert.equal(reusedGrant.response.status, 412);
    assert.equal(reusedGrant.body.error?.code, "STEP_UP_INVALID");
    assert.equal(
      await prisma.policy_config.count({ where: { org_id: orgId } }),
      1,
      "reused grant does not create another version",
    );

    const badBodyCases = [
      { effectiveFrom: "2026-02-30", rules: {} },
      { effectiveFrom: "2021-01-01", rules: [] },
      { effectiveFrom: "2021-01-01", rules: null },
      {
        effectiveFrom: "2021-01-01",
        rules: {
          payDayFractions: { PRESENT: { numerator: 1, denominator: 0 } },
        },
      },
      {
        effectiveFrom: "2021-01-01",
        rules: { payDayFractions: { PRESENT: { numerator: -1, denominator: 1 } } },
      },
      { rules: {} },
    ];
    for (const body of badBodyCases) {
      const grantForBad = await issuePinGrant(token, "createPolicyVersion", orgId);
      const result = await invoke(
        createPolicyVersion as Handler,
        makeRequest("POST", "/policy", {
          token,
          idempotencyKey: randomUUID(),
          stepUpGrant: grantForBad,
          body,
        }),
      );
      assert.equal(result.response.status, 400, JSON.stringify(body));
      assertValid(validators.error, result.body, "invalid policy body");
      assert.equal(result.body.error?.code, "VALIDATION_FAILED");
    }

    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: "T15 Other Organization" },
    });
    const otherProject = await createProject(prisma, otherOrgId);
    const crossGrant = await issuePinGrant(token, "createPolicyVersion", otherProject.id);
    const crossOrg = await invoke(
      createPolicyVersion as Handler,
      makeRequest("POST", "/policy", {
        token,
        idempotencyKey: randomUUID(),
        stepUpGrant: crossGrant,
        body: {
          projectId: otherProject.id,
          effectiveFrom: "2021-01-01",
          rules: {},
        },
      }),
    );
    assert.equal(crossOrg.response.status, 404);
    assertValid(validators.error, crossOrg.body, "cross-org policy project");
    assert.equal(crossOrg.body.error?.code, "NOT_FOUND");

    const superAdmin = await createUser(prisma, orgId, { role: "SUPER_ADMIN" });
    const superToken = await loginUser(superAdmin);
    await enrollPin(superToken);
    const superGrant = await issuePinGrant(superToken, "createPolicyVersion", orgId);
    const superCreated = await invoke(
      createPolicyVersion as Handler,
      makeRequest("POST", "/policy", {
        token: superToken,
        idempotencyKey: randomUUID(),
        stepUpGrant: superGrant,
        body: ORG_POLICY_V2,
      }),
    );
    assert.equal(superCreated.response.status, 200);
    const superData = (superCreated.body as PolicyBody).data;
    assert.equal(superData.versionNo, 2);
  });
});

test("getOrganization and updateOrganization cover roles, validation, version conflict and replay", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    for (const role of ROLES) {
      const user = await createUser(prisma, orgId, { role });
      const token = await loginUser(user);
      const result = await invoke(
        getOrganization as Handler,
        makeRequest("GET", "/organization", { token }),
      );
      assert.equal(result.response.status, 200, `getOrganization ${role}`);
      assertValid(
        validators.success.getOrganization,
        result.body,
        `getOrganization ${role}`,
      );
      const data = result.body.data as { name: string; version: number };
      assert.equal(data.name, `T15 Organization ${orgId}`);
      assert.equal(data.version, 1);
    }

    const admin = await createUser(prisma, orgId, { role: "ADMIN" });
    const adminToken = await loginUser(admin);
    const key = randomUUID();
    const updated = await invoke(
      updateOrganization as Handler,
      makeRequest("PATCH", "/organization", {
        token: adminToken,
        idempotencyKey: key,
        body: {
          name: "Updated Organization",
          legalName: "Updated Legal",
          address: "1 Main Road",
          city: "Pune",
          state: "Maharashtra",
          stateCode: "MH",
          pinCode: "411001",
          gstin: "27ABCDE1234F1Z5",
          version: 1,
        },
      }),
    );
    assert.equal(updated.response.status, 200);
    assertValid(
      validators.success.updateOrganization,
      updated.body,
      "updateOrganization",
    );
    const updatedData = updated.body.data as Record<string, unknown>;
    assert.equal(updatedData.name, "Updated Organization");
    assert.equal(updatedData.version, 2);
    assert.equal(updatedData.stateCode, "MH");
    assert.equal(
      await prisma.security_audit_log.count({
        where: { org_id: orgId, action: "organization.update", result: "ALLOW" },
      }),
      1,
    );

    const replayed = await invoke(
      updateOrganization as Handler,
      makeRequest("PATCH", "/organization", {
        token: adminToken,
        idempotencyKey: key,
        body: {
          name: "Updated Organization",
          legalName: "Updated Legal",
          address: "1 Main Road",
          city: "Pune",
          state: "Maharashtra",
          stateCode: "MH",
          pinCode: "411001",
          gstin: "27ABCDE1234F1Z5",
          version: 1,
        },
      }),
    );
    assert.equal(replayed.response.status, 200);
    assert.deepEqual(replayed.body, updated.body);
    assert.equal(
      await prisma.security_audit_log.count({
        where: { org_id: orgId, action: "organization.update", result: "ALLOW" },
      }),
      1,
      "replay writes one audit row",
    );

    const stale = await invoke(
      updateOrganization as Handler,
      makeRequest("PATCH", "/organization", {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: { name: "Stale Update", version: 1 },
      }),
    );
    assert.equal(stale.response.status, 412);
    assertValid(validators.error, stale.body, "stale organization version");
    assert.equal(stale.body.error?.code, "VERSION_CONFLICT");

    const invalidCases = [
      { version: 2 },
      { name: "", version: 2 },
      { name: "Bad", version: 0 },
      { name: "Bad", version: "two" },
      { name: "Bad", version: 2, stateCode: "MAH" },
    ];
    for (const body of invalidCases) {
      const result = await invoke(
        updateOrganization as Handler,
        makeRequest("PATCH", "/organization", {
          token: adminToken,
          idempotencyKey: randomUUID(),
          body,
        }),
      );
      assert.equal(result.response.status, 400, JSON.stringify(body));
      assertValid(validators.error, result.body, "invalid organization body");
      assert.equal(result.body.error?.code, "VALIDATION_FAILED");
    }

    const missingKey = await invoke(
      updateOrganization as Handler,
      makeRequest("PATCH", "/organization", {
        token: adminToken,
        body: { name: "No Key", version: 2 },
      }),
    );
    assert.equal(missingKey.response.status, 400);
    assert.equal(missingKey.body.error?.code, "VALIDATION_FAILED");

    const superAdmin = await createUser(prisma, orgId, { role: "SUPER_ADMIN" });
    const superToken = await loginUser(superAdmin);
    const superUpdated = await invoke(
      updateOrganization as Handler,
      makeRequest("PATCH", "/organization", {
        token: superToken,
        idempotencyKey: randomUUID(),
        body: { name: "Super Updated", version: 2 },
      }),
    );
    assert.equal(superUpdated.response.status, 200);
    assert.equal((superUpdated.body.data as { version: number }).version, 3);

    const unauth = await invoke(
      getOrganization as Handler,
      makeRequest("GET", "/organization"),
    );
    assert.equal(unauth.response.status, 401);
    assert.equal(unauth.body.error?.code, "UNAUTHENTICATED");
  });
});

test("listAuditLog is admin-only, org-scoped, cursor paginated and validates input", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, { role: "ADMIN" });
    const adminToken = await loginUser(admin);
    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: "T15 Audit Other Organization" },
    });

    await prisma.security_audit_log.createMany({
      data: [
        {
          org_id: orgId,
          actor_id: admin.id,
          action: "test.audit.one",
          result: "ALLOW",
          created_at: new Date("2099-01-01T00:00:00.000Z"),
        },
        {
          org_id: orgId,
          actor_id: admin.id,
          action: "test.audit.two",
          result: "DENY",
          created_at: new Date("2099-01-02T00:00:00.000Z"),
        },
        {
          org_id: orgId,
          actor_id: null,
          action: "test.audit.three",
          result: "ALLOW",
          created_at: new Date("2099-01-03T00:00:00.000Z"),
        },
        {
          org_id: otherOrgId,
          actor_id: null,
          action: "test.audit.other-org",
          result: "ALLOW",
          created_at: new Date("2099-01-04T00:00:00.000Z"),
        },
      ],
    });

    const firstPage = await invoke(
      listAuditLog as Handler,
      makeRequest("GET", "/audit-log?limit=2", { token: adminToken }),
    );
    assert.equal(firstPage.response.status, 200);
    assertValid(validators.success.listAuditLog, firstPage.body, "audit page 1");
    const firstData = firstPage.body.data as Array<{
      action: string;
      actorId?: string;
      result: string;
      createdAt: string;
    }>;
    const firstMeta = firstPage.body.meta as {
      hasMore?: boolean;
      nextCursor?: string;
    };
    assert.equal(firstData.length, 2);
    assert.equal(firstData[0]?.action, "test.audit.three");
    assert.equal(firstData[1]?.action, "test.audit.two");
    assert.equal(firstData[0]?.actorId, undefined);
    assert.equal(firstData[0]?.result, "ALLOW");
    assert.equal(firstMeta.hasMore, true);
    assert.ok(firstMeta.nextCursor);

    const secondPage = await invoke(
      listAuditLog as Handler,
      makeRequest(
        "GET",
        `/audit-log?limit=2&cursor=${encodeURIComponent(firstMeta.nextCursor ?? "")}`,
        { token: adminToken },
      ),
    );
    assert.equal(secondPage.response.status, 200);
    assertValid(validators.success.listAuditLog, secondPage.body, "audit page 2");
    const secondData = secondPage.body.data as Array<{
      action: string;
      createdAt: string;
    }>;
    const secondMeta = secondPage.body.meta as {
      hasMore?: boolean;
      nextCursor?: string;
    };
    assert.ok(secondData.length >= 1);
    assert.equal(secondData[0]?.action, "test.audit.one");
    assert.equal(secondMeta.hasMore, false);
    const combined = [...firstData, ...secondData];
    assert.equal(
      new Set(combined.map((row) => `${row.action}:${row.createdAt}`)).size,
      combined.length,
      "cursor pagination returns no duplicate rows",
    );
    assert.ok(
      !JSON.stringify(combined).includes("other-org"),
      "other org audit rows are not returned",
    );

    const superAdmin = await createUser(prisma, orgId, { role: "SUPER_ADMIN" });
    const superToken = await loginUser(superAdmin);
    const superRead = await invoke(
      listAuditLog as Handler,
      makeRequest("GET", "/audit-log", { token: superToken }),
    );
    assert.equal(superRead.response.status, 200);
    assertValid(validators.success.listAuditLog, superRead.body, "audit super admin");

    for (const role of ["SUPERVISOR", "EMPLOYEE", "VIEWER"] as const) {
      const user = await createUser(prisma, orgId, { role });
      const token = await loginUser(user);
      const forbidden = await invoke(
        listAuditLog as Handler,
        makeRequest("GET", "/audit-log", { token }),
      );
      assert.equal(forbidden.response.status, 403, `audit forbidden ${role}`);
      assertValid(validators.error, forbidden.body, `audit forbidden ${role}`);
      assert.equal(forbidden.body.error?.code, "FORBIDDEN");
    }

    for (const query of ["limit=0", "limit=abc", "limit=1000", "cursor=not-a-cursor"]) {
      const bad = await invoke(
        listAuditLog as Handler,
        makeRequest("GET", `/audit-log?${query}`, { token: adminToken }),
      );
      assert.equal(bad.response.status, 400, query);
      assertValid(validators.error, bad.body, `audit invalid ${query}`);
      assert.equal(bad.body.error?.code, "VALIDATION_FAILED");
    }

    const unauth = await invoke(
      listAuditLog as Handler,
      makeRequest("GET", "/audit-log"),
    );
    assert.equal(unauth.response.status, 401);
    assert.equal(unauth.body.error?.code, "UNAUTHENTICATED");
  });
});
