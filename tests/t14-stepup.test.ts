import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  createHash,
  generateKeyPairSync,
  randomUUID,
  sign as cryptoSign,
  type KeyObject,
} from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test, { after } from "node:test";

import bcrypt from "bcryptjs";

import { GET as getCapabilities } from "../src/app/api/mobile/v1/me/capabilities/route";
import { POST as registerDeviceKey } from "../src/app/api/mobile/v1/me/device-keys/route";
import { POST as setPin } from "../src/app/api/mobile/v1/me/step-up/pin/route";
import { POST as stepUpChallenge } from "../src/app/api/mobile/v1/me/step-up/challenge/route";
import { POST as stepUpVerify } from "../src/app/api/mobile/v1/me/step-up/verify/route";
import { POST as resetPin } from "../src/app/api/mobile/v1/admin/users/[id]/step-up/reset/route";
import { POST as login } from "../src/app/api/mobile/v1/auth/login/route";

import {
  CAPABILITY_IDS,
  CAPABILITY_MATRIX,
  gatedActionsFor,
  type CapabilityEffect,
} from "../src/server/domain/identity/capabilities";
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

process.env.AUTH_SECRET ??= "t14-test-secret-0123456789abcdef";

const ROLES = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "EMPLOYEE",
  "VIEWER",
] as const;
type TestRole = (typeof ROLES)[number];

const EXPECTED_MATRIX: Record<
  string,
  Record<TestRole, CapabilityEffect>
> = {
  "auth.self": {
    SUPER_ADMIN: "allow",
    ADMIN: "allow",
    SUPERVISOR: "allow",
    EMPLOYEE: "allow",
    VIEWER: "allow",
  },
  "admin.org": {
    SUPER_ADMIN: "allow",
    ADMIN: "allow",
    SUPERVISOR: "deny",
    EMPLOYEE: "deny",
    VIEWER: "deny",
  },
  "overview.view": {
    SUPER_ADMIN: "allow",
    ADMIN: "allow",
    SUPERVISOR: "deny",
    EMPLOYEE: "deny",
    VIEWER: "read_only",
  },
  "people.view": {
    SUPER_ADMIN: "allow",
    ADMIN: "allow",
    SUPERVISOR: "scope",
    EMPLOYEE: "own",
    VIEWER: "read_only",
  },
  "attendance.mark": {
    SUPER_ADMIN: "allow",
    ADMIN: "allow",
    SUPERVISOR: "allow",
    EMPLOYEE: "deny",
    VIEWER: "deny",
  },
  "attendance.correct_pre_lock": {
    SUPER_ADMIN: "allow",
    ADMIN: "allow",
    SUPERVISOR: "allow",
    EMPLOYEE: "deny",
    VIEWER: "deny",
  },
  "attendance.correct_post_lock": {
    SUPER_ADMIN: "step_up",
    ADMIN: "step_up",
    SUPERVISOR: "deny",
    EMPLOYEE: "deny",
    VIEWER: "deny",
  },
  "requests.approve": {
    SUPER_ADMIN: "allow",
    ADMIN: "allow",
    SUPERVISOR: "scope",
    EMPLOYEE: "deny",
    VIEWER: "deny",
  },
  "payroll.view": {
    SUPER_ADMIN: "allow",
    ADMIN: "allow",
    SUPERVISOR: "scope",
    EMPLOYEE: "own",
    VIEWER: "read_only",
  },
  "payroll.mark_paid": {
    SUPER_ADMIN: "step_up",
    ADMIN: "step_up",
    SUPERVISOR: "deny",
    EMPLOYEE: "deny",
    VIEWER: "deny",
  },
  "advances.manage": {
    SUPER_ADMIN: "step_up",
    ADMIN: "step_up",
    SUPERVISOR: "deny",
    EMPLOYEE: "own",
    VIEWER: "deny",
  },
  "invoices.view": {
    SUPER_ADMIN: "allow",
    ADMIN: "allow",
    SUPERVISOR: "allow",
    EMPLOYEE: "deny",
    VIEWER: "read_only",
  },
  "invoices.create_void": {
    SUPER_ADMIN: "step_up",
    ADMIN: "step_up",
    SUPERVISOR: "deny",
    EMPLOYEE: "deny",
    VIEWER: "deny",
  },
  "payments.record_reverse": {
    SUPER_ADMIN: "step_up",
    ADMIN: "step_up",
    SUPERVISOR: "step_up",
    EMPLOYEE: "deny",
    VIEWER: "deny",
  },
  "settlement.exit": {
    SUPER_ADMIN: "step_up",
    ADMIN: "step_up",
    SUPERVISOR: "deny",
    EMPLOYEE: "own",
    VIEWER: "deny",
  },
  "accounts.archive_delete": {
    SUPER_ADMIN: "step_up",
    ADMIN: "step_up",
    SUPERVISOR: "deny",
    EMPLOYEE: "deny",
    VIEWER: "deny",
  },
  "requests.self_service": {
    SUPER_ADMIN: "own",
    ADMIN: "own",
    SUPERVISOR: "own",
    EMPLOYEE: "own",
    VIEWER: "deny",
  },
  "files.view_download": {
    SUPER_ADMIN: "scope",
    ADMIN: "scope",
    SUPERVISOR: "scope",
    EMPLOYEE: "own",
    VIEWER: "read_only",
  },
  "policy.configure": {
    SUPER_ADMIN: "allow",
    ADMIN: "allow",
    SUPERVISOR: "deny",
    EMPLOYEE: "deny",
    VIEWER: "deny",
  },
};

const ALL_GATED_ACTIONS = [
  "resetPin",
  "updatePerson",
  "deleteTestPerson",
  "archivePerson",
  "exitPerson",
  "finaliseSettlement",
  "paySettlement",
  "lockPayRun",
  "voidPayRun",
  "payLine",
  "reversePayLine",
  "createAdjustment",
  "giveAdvance",
  "adjustAdvance",
  "createRecovery",
  "createInvoice",
  "voidInvoice",
  "recordPayment",
  "reversePayment",
  "createCreditNote",
  "createPolicyVersion",
];

function requireAdminUrl(): string {
  if (!adminUrl) {
    throw new Error(
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T14 tests",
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
  const name = `erp_t14_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
      data: { id: orgId, name: `T14 Organization ${orgId}` },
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
      getCapabilities: success("/me/capabilities", "get"),
      registerDeviceKey: success("/me/device-keys", "post"),
      setPin: success("/me/step-up/pin", "post"),
      stepUpChallenge: success("/me/step-up/challenge", "post"),
      stepUpVerify: success("/me/step-up/verify", "post"),
      resetPin: success("/admin/users/{id}/step-up/reset", "post"),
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
  options: {
    role?: TestRole;
    fullName?: string;
    password?: string;
  } = {},
): Promise<TestUser> {
  const id = randomUUID();
  const email = `t14-${id}@example.test`;
  const password = options.password ?? "Password123!";
  await prisma.user_account.create({
    data: {
      id,
      org_id: orgId,
      role: options.role ?? "ADMIN",
      full_name: options.fullName ?? "T14 User",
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
    "x-forwarded-for": "203.0.113.40",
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

async function invoke(
  handler: Handler,
  request: Request,
  params?: Record<string, string>,
) {
  const response = await handler(
    request,
    params ? { params: Promise.resolve(params) } : undefined,
  );
  const body = (await response.json()) as Record<string, unknown> & {
    data?: Record<string, unknown>;
    error?: { code?: string; message?: string; details?: Record<string, unknown> };
  };
  return { response, body };
}

type Tokens = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
};

async function loginUser(
  user: TestUser,
  options: { deviceId?: string; sharedDevice?: boolean } = {},
) {
  const result = await invoke(
    login as Handler,
    makeRequest("POST", "/auth/login", {
      body: {
        identifier: user.email,
        password: user.password,
        deviceId: options.deviceId ?? `device-${user.id}`,
        sharedDevice: options.sharedDevice ?? false,
      },
    }),
  );
  assert.equal(result.response.status, 200);
  const tokens = result.body.data as unknown as Tokens;
  return tokens.accessToken;
}

function makeKeyPair(): { publicKey: string; privateKey: KeyObject } {
  const pair = generateKeyPairSync("ec", { namedCurve: "P-256" });
  return {
    publicKey: pair.publicKey
      .export({ type: "spki", format: "der" })
      .toString("base64"),
    privateKey: pair.privateKey,
  };
}

function signaturePayload(
  challengeId: string,
  nonce: string,
  action: string,
  resourceId?: string,
): string {
  return `${challengeId}.${nonce}.${action}.${resourceId ?? ""}`;
}

function signPayload(
  challengeId: string,
  nonce: string,
  action: string,
  resourceId: string | undefined,
  privateKey: KeyObject,
): string {
  return cryptoSign(
    "sha256",
    Buffer.from(signaturePayload(challengeId, nonce, action, resourceId), "utf8"),
    privateKey,
  ).toString("base64");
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
  return result;
}

async function issuePinGrant(
  token: string,
  action: string,
  resourceId: string | undefined,
  pin = "1234",
) {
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

test("T14-01 every role against every matrix row", async () => {
  assert.deepEqual([...CAPABILITY_IDS].sort(), Object.keys(EXPECTED_MATRIX).sort());
  for (const capability of CAPABILITY_IDS) {
    assert.deepEqual(
      CAPABILITY_MATRIX[capability],
      EXPECTED_MATRIX[capability],
      `matrix mismatch for ${capability}`,
    );
  }

  for (const role of ROLES) {
    const expectedCapabilities = CAPABILITY_IDS.filter(
      (capability) => EXPECTED_MATRIX[capability]?.[role] !== "deny",
    );
    const expectedGated =
      role === "SUPERVISOR"
        ? ["recordPayment"]
        : role === "EMPLOYEE" || role === "VIEWER"
          ? []
          : ALL_GATED_ACTIONS;
    assert.deepEqual(
      gatedActionsFor(role),
      expectedGated,
      `gated actions mismatch for ${role}`,
    );

    await withFreshDatabase(async ({ prisma, orgId }) => {
      const user = await createUser(prisma, orgId, { role });
      const token = await loginUser(user);
      const capabilities = await invoke(
        getCapabilities as Handler,
        makeRequest("GET", "/me/capabilities", { token }),
      );
      assert.equal(capabilities.response.status, 200);
      assertValid(
        validators.success.getCapabilities,
        capabilities.body,
        `capabilities ${role}`,
      );
      assert.deepEqual(capabilities.body.data?.capabilities, expectedCapabilities);
      assert.deepEqual(capabilities.body.data?.gatedActions, expectedGated);
      assert.equal(capabilities.body.data?.policyVersion, "unversioned");

      const target = await createUser(prisma, orgId, { role: "EMPLOYEE" });
      const reset = await invoke(
        resetPin as Handler,
        makeRequest("POST", `/admin/users/${target.id}/step-up/reset`, {
          token,
          idempotencyKey: randomUUID(),
        }),
        { id: target.id },
      );
      if (role === "SUPER_ADMIN" || role === "ADMIN") {
        assert.equal(reset.response.status, 412);
        assertValid(validators.error, reset.body, `resetPin role ${role}`);
        assert.equal(reset.body.error?.code, "STEP_UP_REQUIRED");
      } else {
        assert.equal(reset.response.status, 403);
        assertValid(validators.error, reset.body, `forbidden resetPin ${role}`);
        assert.equal(reset.body.error?.code, "FORBIDDEN");
      }
    });
  }
});

test("T14-02 grant reused or used for another resource is refused", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const actor = await createUser(prisma, orgId, { role: "ADMIN" });
    const targetA = await createUser(prisma, orgId, { role: "EMPLOYEE" });
    const targetB = await createUser(prisma, orgId, { role: "EMPLOYEE" });
    const token = await loginUser(actor);
    await enrollPin(token);

    await prisma.step_up_credential.create({
      data: {
        user_id: targetA.id,
        pin_hash: await bcrypt.hash("4321", 4),
      },
    });
    await prisma.step_up_credential.create({
      data: {
        user_id: targetB.id,
        pin_hash: await bcrypt.hash("5678", 4),
      },
    });

    const firstGrant = await issuePinGrant(token, "resetPin", targetA.id);
    const firstReset = await invoke(
      resetPin as Handler,
      makeRequest("POST", `/admin/users/${targetA.id}/step-up/reset`, {
        token,
        idempotencyKey: randomUUID(),
        stepUpGrant: firstGrant.grant,
      }),
      { id: targetA.id },
    );
    assert.equal(firstReset.response.status, 200);
    assertValid(validators.success.resetPin, firstReset.body, "first resetPin");
    assert.deepEqual(firstReset.body.data, { ok: true });
    assert.equal(
      await prisma.step_up_credential.findUnique({
        where: { user_id: targetA.id },
      }),
      null,
    );

    const replayWithNewKey = await invoke(
      resetPin as Handler,
      makeRequest("POST", `/admin/users/${targetA.id}/step-up/reset`, {
        token,
        idempotencyKey: randomUUID(),
        stepUpGrant: firstGrant.grant,
      }),
      { id: targetA.id },
    );
    assert.equal(replayWithNewKey.response.status, 412);
    assertValid(validators.error, replayWithNewKey.body, "reused grant");
    assert.equal(replayWithNewKey.body.error?.code, "STEP_UP_INVALID");

    const wrongResourceGrant = await issuePinGrant(token, "resetPin", targetA.id);
    const wrongResource = await invoke(
      resetPin as Handler,
      makeRequest("POST", `/admin/users/${targetB.id}/step-up/reset`, {
        token,
        idempotencyKey: randomUUID(),
        stepUpGrant: wrongResourceGrant.grant,
      }),
      { id: targetB.id },
    );
    assert.equal(wrongResource.response.status, 412);
    assertValid(validators.error, wrongResource.body, "wrong resource grant");
    assert.equal(wrongResource.body.error?.code, "STEP_UP_INVALID");
    assert.ok(
      await prisma.step_up_credential.findUnique({
        where: { user_id: targetB.id },
      }),
      "target B credential was not reset",
    );

    const deniedAudit = await prisma.security_audit_log.findMany({
      where: {
        action: "stepUp.grant.consume",
        result: "DENY",
      },
    });
    assert.ok(deniedAudit.length >= 2, "grant refusals were audited");
  });
});

test("T14-03 5 wrong PINs lock for 15 minutes", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const user = await createUser(prisma, orgId, { role: "ADMIN" });
    const token = await loginUser(user);
    await enrollPin(token);

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const wrong = await invoke(
        stepUpVerify as Handler,
        makeRequest("POST", "/me/step-up/verify", {
          token,
          body: { action: "resetPin", pin: "0000" },
        }),
      );
      assert.equal(wrong.response.status, 412);
      assertValid(validators.error, wrong.body, `wrong pin ${attempt}`);
      assert.equal(wrong.body.error?.code, "STEP_UP_INVALID");
      const credential = await prisma.step_up_credential.findUnique({
        where: { user_id: user.id },
      });
      assert.equal(credential?.failed_attempts, attempt);
      assert.equal(credential?.locked_until, null);
    }

    const beforeLock = Date.now();
    const fifth = await invoke(
      stepUpVerify as Handler,
      makeRequest("POST", "/me/step-up/verify", {
        token,
        body: { action: "resetPin", pin: "0000" },
      }),
    );
    assert.equal(fifth.response.status, 412);
    assert.equal(fifth.body.error?.code, "STEP_UP_INVALID");
    const locked = await prisma.step_up_credential.findUnique({
      where: { user_id: user.id },
    });
    assert.equal(locked?.failed_attempts, 5);
    assert.ok(locked?.locked_until, "credential is locked");
    const lockMs = locked!.locked_until!.getTime() - beforeLock;
    assert.ok(lockMs >= 14 * 60_000 && lockMs <= 16 * 60_000, `lock duration ${lockMs}`);

    const lockedAttempt = await invoke(
      stepUpVerify as Handler,
      makeRequest("POST", "/me/step-up/verify", {
        token,
        body: { action: "resetPin", pin: "1234" },
      }),
    );
    assert.equal(lockedAttempt.response.status, 429);
    assertValid(validators.error, lockedAttempt.body, "locked pin");
    assert.equal(lockedAttempt.body.error?.code, "RATE_LIMITED");
    assert.ok(
      typeof lockedAttempt.body.error?.details?.retryAfterSeconds === "number" &&
        (lockedAttempt.body.error.details.retryAfterSeconds as number) > 0,
    );
    assert.equal(
      await prisma.step_up_grant.count({
        where: { session_id: (await prisma.device_session.findFirstOrThrow({
          where: { user_id: user.id },
        })).id },
      }),
      0,
    );

    await prisma.step_up_credential.update({
      where: { user_id: user.id },
      data: { locked_until: new Date(Date.now() - 1000) },
    });
    const afterExpiry = await issuePinGrant(token, "resetPin", user.id);
    assert.ok(afterExpiry.grant);
    const unlocked = await prisma.step_up_credential.findUnique({
      where: { user_id: user.id },
    });
    assert.equal(unlocked?.failed_attempts, 0);
    assert.equal(unlocked?.locked_until, null);
  });
});

test("T14-04 biometric refused on a shared-device session", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const actor = await createUser(prisma, orgId, { role: "ADMIN" });
    const target = await createUser(prisma, orgId, { role: "EMPLOYEE" });
    const keys = makeKeyPair();

    const sharedToken = await loginUser(actor, {
      deviceId: "shared-device",
      sharedDevice: true,
    });
    const sharedSession = await prisma.device_session.findFirstOrThrow({
      where: { user_id: actor.id, device_id: "shared-device" },
    });
    assert.equal(sharedSession.shared_device, true);

    const registered = await invoke(
      registerDeviceKey as Handler,
      makeRequest("POST", "/me/device-keys", {
        token: sharedToken,
        body: { publicKey: keys.publicKey, algorithm: "ES256" },
      }),
    );
    assert.equal(registered.response.status, 200);
    assertValid(validators.success.registerDeviceKey, registered.body, "device key");

    const challenge = await invoke(
      stepUpChallenge as Handler,
      makeRequest("POST", "/me/step-up/challenge", {
        token: sharedToken,
        body: { action: "resetPin", resourceId: target.id },
      }),
    );
    assert.equal(challenge.response.status, 200);
    assertValid(
      validators.success.stepUpChallenge,
      challenge.body,
      "shared device challenge",
    );
    const challengeData = challenge.body.data as unknown as {
      challengeId: string;
      nonce: string;
      expiresAt: string;
    };
    const sharedVerify = await invoke(
      stepUpVerify as Handler,
      makeRequest("POST", "/me/step-up/verify", {
        token: sharedToken,
        body: {
          action: "resetPin",
          resourceId: target.id,
          challengeId: challengeData.challengeId,
          signature: signPayload(
            challengeData.challengeId,
            challengeData.nonce,
            "resetPin",
            target.id,
            keys.privateKey,
          ),
        },
      }),
    );
    assert.equal(sharedVerify.response.status, 412);
    assertValid(validators.error, sharedVerify.body, "shared biometric refusal");
    assert.equal(sharedVerify.body.error?.code, "STEP_UP_INVALID");
    assert.equal(
      await prisma.step_up_grant.count({ where: { session_id: sharedSession.id } }),
      0,
      "shared-device biometric issued no grant",
    );

    const personalToken = await loginUser(actor, {
      deviceId: "personal-device",
      sharedDevice: false,
    });
    const personalRegister = await invoke(
      registerDeviceKey as Handler,
      makeRequest("POST", "/me/device-keys", {
        token: personalToken,
        body: { publicKey: keys.publicKey, algorithm: "ES256" },
      }),
    );
    assert.equal(personalRegister.response.status, 200);
    const personalChallenge = await invoke(
      stepUpChallenge as Handler,
      makeRequest("POST", "/me/step-up/challenge", {
        token: personalToken,
        body: { action: "resetPin", resourceId: target.id },
      }),
    );
    const personalData = personalChallenge.body.data as unknown as {
      challengeId: string;
      nonce: string;
      expiresAt: string;
    };
    const personalVerify = await invoke(
      stepUpVerify as Handler,
      makeRequest("POST", "/me/step-up/verify", {
        token: personalToken,
        body: {
          action: "resetPin",
          resourceId: target.id,
          challengeId: personalData.challengeId,
          signature: signPayload(
            personalData.challengeId,
            personalData.nonce,
            "resetPin",
            target.id,
            keys.privateKey,
          ),
        },
      }),
    );
    assert.equal(personalVerify.response.status, 200);
    assertValid(
      validators.success.stepUpVerify,
      personalVerify.body,
      "personal biometric verify",
    );
  });
});

test("T14-05 capabilities, device-key and PIN contracts", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, { role: "ADMIN" });
    const token = await loginUser(admin);
    const yesterday = new Date();
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const future = new Date();
    future.setUTCDate(future.getUTCDate() + 30);
    await prisma.policy_config.create({
      data: {
        org_id: orgId,
        version_no: 1,
        effective_from: new Date("2020-01-01T00:00:00.000Z"),
        rules: {},
        created_by: admin.id,
      },
    });
    await prisma.policy_config.create({
      data: {
        org_id: orgId,
        version_no: 2,
        effective_from: yesterday,
        rules: {},
        created_by: admin.id,
      },
    });
    await prisma.policy_config.create({
      data: {
        org_id: orgId,
        version_no: 3,
        effective_from: future,
        rules: {},
        created_by: admin.id,
      },
    });

    const capabilities = await invoke(
      getCapabilities as Handler,
      makeRequest("GET", "/me/capabilities", { token }),
    );
    assert.equal(capabilities.response.status, 200);
    assertValid(
      validators.success.getCapabilities,
      capabilities.body,
      "capabilities with policy",
    );
    assert.equal(capabilities.body.data?.policyVersion, "v2");

    const unauthCapabilities = await invoke(
      getCapabilities as Handler,
      makeRequest("GET", "/me/capabilities"),
    );
    assert.equal(unauthCapabilities.response.status, 401);
    assertValid(validators.error, unauthCapabilities.body, "unauth capabilities");
    assert.equal(unauthCapabilities.body.error?.code, "UNAUTHENTICATED");

    const unauthKey = await invoke(
      registerDeviceKey as Handler,
      makeRequest("POST", "/me/device-keys", {
        body: { publicKey: makeKeyPair().publicKey, algorithm: "ES256" },
      }),
    );
    assert.equal(unauthKey.response.status, 401);
    assert.equal(unauthKey.body.error?.code, "UNAUTHENTICATED");

    const badAlgorithm = await invoke(
      registerDeviceKey as Handler,
      makeRequest("POST", "/me/device-keys", {
        token,
        body: { publicKey: makeKeyPair().publicKey, algorithm: "RS256" },
      }),
    );
    assert.equal(badAlgorithm.response.status, 400);
    assertValid(validators.error, badAlgorithm.body, "bad device algorithm");
    assert.equal(badAlgorithm.body.error?.code, "VALIDATION_FAILED");

    const badPublicKey = await invoke(
      registerDeviceKey as Handler,
      makeRequest("POST", "/me/device-keys", {
        token,
        body: { publicKey: "not-a-key", algorithm: "ES256" },
      }),
    );
    assert.equal(badPublicKey.response.status, 400);
    assert.equal(badPublicKey.body.error?.code, "VALIDATION_FAILED");

    const missingKeyFields = await invoke(
      registerDeviceKey as Handler,
      makeRequest("POST", "/me/device-keys", {
        token,
        body: { algorithm: "ES256" },
      }),
    );
    assert.equal(missingKeyFields.response.status, 400);
    assert.equal(missingKeyFields.body.error?.code, "VALIDATION_FAILED");

    const keys = makeKeyPair();
    const registered = await invoke(
      registerDeviceKey as Handler,
      makeRequest("POST", "/me/device-keys", {
        token,
        body: { publicKey: keys.publicKey, algorithm: "ES256" },
      }),
    );
    assert.equal(registered.response.status, 200);
    assertValid(
      validators.success.registerDeviceKey,
      registered.body,
      "register device key",
    );
    assert.deepEqual(registered.body.data, { ok: true });
    const secondKeys = makeKeyPair();
    const rotatedKey = await invoke(
      registerDeviceKey as Handler,
      makeRequest("POST", "/me/device-keys", {
        token,
        body: { publicKey: secondKeys.publicKey, algorithm: "ES256" },
      }),
    );
    assert.equal(rotatedKey.response.status, 200);
    const storedKeys = await prisma.device_key.findMany({
      where: {
        device_session: { user_id: admin.id },
        revoked_at: null,
      },
    });
    assert.equal(storedKeys.length, 1);
    assert.equal(
      Buffer.from(storedKeys[0]!.public_key).toString("base64"),
      secondKeys.publicKey,
    );

    const unauthPin = await invoke(
      setPin as Handler,
      makeRequest("POST", "/me/step-up/pin", {
        body: { password: admin.password, pin: "1234" },
      }),
    );
    assert.equal(unauthPin.response.status, 401);
    assert.equal(unauthPin.body.error?.code, "UNAUTHENTICATED");

    const wrongPassword = await invoke(
      setPin as Handler,
      makeRequest("POST", "/me/step-up/pin", {
        token,
        body: { password: "WrongPassword1!", pin: "1234" },
      }),
    );
    assert.equal(wrongPassword.response.status, 400);
    assertValid(validators.error, wrongPassword.body, "wrong reauth password");
    assert.equal(wrongPassword.body.error?.code, "VALIDATION_FAILED");

    for (const badPin of ["12", "12345", "12ab", ""]) {
      const invalidPin = await invoke(
        setPin as Handler,
        makeRequest("POST", "/me/step-up/pin", {
          token,
          body: { password: admin.password, pin: badPin },
        }),
      );
      assert.equal(invalidPin.response.status, 400, `pin ${JSON.stringify(badPin)}`);
      assert.equal(invalidPin.body.error?.code, "VALIDATION_FAILED");
    }

    const enrolled = await enrollPin(token);
    assert.equal(enrolled.response.status, 200);
    assertValid(validators.success.setPin, enrolled.body, "set pin");
    assert.deepEqual(enrolled.body.data, { ok: true });
    const credential = await prisma.step_up_credential.findUniqueOrThrow({
      where: { user_id: admin.id },
    });
    assert.notEqual(credential.pin_hash, "1234");
    assert.equal(await bcrypt.compare("1234", credential.pin_hash), true);
    const auditRows = await prisma.security_audit_log.findMany({
      where: { actor_id: admin.id },
    });
    assert.ok(auditRows.length > 0);
    for (const row of auditRows) {
      const serialized = JSON.stringify(row.metadata ?? {});
      assert.ok(!serialized.includes("1234"), "audit does not contain raw PIN");
      assert.ok(!serialized.includes(keys.publicKey), "audit does not contain key");
    }
  });
});

test("T14-06 step-up challenge and verify bindings", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, { role: "ADMIN" });
    const target = await createUser(prisma, orgId, { role: "EMPLOYEE" });
    const supervisor = await createUser(prisma, orgId, { role: "SUPERVISOR" });
    const token = await loginUser(admin);
    const supervisorToken = await loginUser(supervisor);
    const keys = makeKeyPair();
    await enrollPin(token);
    await invoke(
      registerDeviceKey as Handler,
      makeRequest("POST", "/me/device-keys", {
        token,
        body: { publicKey: keys.publicKey, algorithm: "ES256" },
      }),
    );

    const unauthChallenge = await invoke(
      stepUpChallenge as Handler,
      makeRequest("POST", "/me/step-up/challenge", {
        body: { action: "resetPin", resourceId: target.id },
      }),
    );
    assert.equal(unauthChallenge.response.status, 401);
    assert.equal(unauthChallenge.body.error?.code, "UNAUTHENTICATED");

    for (const badBody of [{}, { action: "" }, { action: "unknownAction" }]) {
      const badChallenge = await invoke(
        stepUpChallenge as Handler,
        makeRequest("POST", "/me/step-up/challenge", {
          token,
          body: badBody,
        }),
      );
      assert.equal(badChallenge.response.status, 400);
      assertValid(validators.error, badChallenge.body, "invalid challenge");
      assert.equal(badChallenge.body.error?.code, "VALIDATION_FAILED");
    }

    const forbiddenAction = await invoke(
      stepUpChallenge as Handler,
      makeRequest("POST", "/me/step-up/challenge", {
        token: supervisorToken,
        body: { action: "resetPin", resourceId: target.id },
      }),
    );
    assert.equal(forbiddenAction.response.status, 403);
    assert.equal(forbiddenAction.body.error?.code, "FORBIDDEN");

    const challenge = await invoke(
      stepUpChallenge as Handler,
      makeRequest("POST", "/me/step-up/challenge", {
        token,
        body: { action: "resetPin", resourceId: target.id },
      }),
    );
    assert.equal(challenge.response.status, 200);
    assertValid(
      validators.success.stepUpChallenge,
      challenge.body,
      "challenge success",
    );
    const challengeData = challenge.body.data as unknown as {
      challengeId: string;
      nonce: string;
      expiresAt: string;
    };
    const challengeRow = await prisma.step_up_challenge.findUniqueOrThrow({
      where: { id: challengeData.challengeId },
    });
    assert.equal(challengeRow.action, "resetPin");
    assert.equal(challengeRow.used_at, null);
    assert.equal(
      challengeRow.resource_hash,
      createHash("sha256").update(target.id).digest("hex"),
    );
    assert.equal(
      Buffer.from(challengeRow.nonce).toString("base64url"),
      challengeData.nonce,
    );
    const expiryMs = new Date(challengeData.expiresAt).getTime() - Date.now();
    assert.ok(expiryMs > 0 && expiryMs <= 10 * 60_000);

    const badVerifyInput = await invoke(
      stepUpVerify as Handler,
      makeRequest("POST", "/me/step-up/verify", {
        token,
        body: { action: "resetPin" },
      }),
    );
    assert.equal(badVerifyInput.response.status, 400);
    assert.equal(badVerifyInput.body.error?.code, "VALIDATION_FAILED");

    const bothMethods = await invoke(
      stepUpVerify as Handler,
      makeRequest("POST", "/me/step-up/verify", {
        token,
        body: {
          action: "resetPin",
          pin: "1234",
          challengeId: challengeData.challengeId,
          signature: "AA==",
        },
      }),
    );
    assert.equal(bothMethods.response.status, 400);
    assert.equal(bothMethods.body.error?.code, "VALIDATION_FAILED");

    const wrongSignature = await invoke(
      stepUpVerify as Handler,
      makeRequest("POST", "/me/step-up/verify", {
        token,
        body: {
          action: "resetPin",
          resourceId: target.id,
          challengeId: challengeData.challengeId,
          signature: signPayload(
            challengeData.challengeId,
            challengeData.nonce,
            "resetPin",
            target.id,
            makeKeyPair().privateKey,
          ),
        },
      }),
    );
    assert.equal(wrongSignature.response.status, 412);
    assert.equal(wrongSignature.body.error?.code, "STEP_UP_INVALID");

    const wrongResource = await invoke(
      stepUpVerify as Handler,
      makeRequest("POST", "/me/step-up/verify", {
        token,
        body: {
          action: "resetPin",
          resourceId: randomUUID(),
          challengeId: challengeData.challengeId,
          signature: signPayload(
            challengeData.challengeId,
            challengeData.nonce,
            "resetPin",
            target.id,
            keys.privateKey,
          ),
        },
      }),
    );
    assert.equal(wrongResource.response.status, 412);
    assert.equal(wrongResource.body.error?.code, "STEP_UP_INVALID");

    const validSignature = signPayload(
      challengeData.challengeId,
      challengeData.nonce,
      "resetPin",
      target.id,
      keys.privateKey,
    );
    const verified = await invoke(
      stepUpVerify as Handler,
      makeRequest("POST", "/me/step-up/verify", {
        token,
        body: {
          action: "resetPin",
          resourceId: target.id,
          challengeId: challengeData.challengeId,
          signature: validSignature,
        },
      }),
    );
    assert.equal(verified.response.status, 200);
    assertValid(validators.success.stepUpVerify, verified.body, "verify success");
    const grantData = verified.body.data as unknown as {
      grant: string;
      expiresAt: string;
    };
    assert.ok(grantData.grant.length > 20);
    const grantRow = await prisma.step_up_grant.findUniqueOrThrow({
      where: {
        token_hash: createHash("sha256").update(grantData.grant).digest("hex"),
      },
    });
    assert.equal(grantRow.action, "resetPin");
    assert.equal(grantRow.resource_hash, challengeRow.resource_hash);
    assert.equal(grantRow.consumed_at, null);
    const grantExpiry = new Date(grantData.expiresAt).getTime() - Date.now();
    assert.ok(grantExpiry > 0 && grantExpiry <= 30 * 60_000);
    const usedChallenge = await prisma.step_up_challenge.findUniqueOrThrow({
      where: { id: challengeData.challengeId },
    });
    assert.ok(usedChallenge.used_at, "challenge marked used");

    const reusedChallenge = await invoke(
      stepUpVerify as Handler,
      makeRequest("POST", "/me/step-up/verify", {
        token,
        body: {
          action: "resetPin",
          resourceId: target.id,
          challengeId: challengeData.challengeId,
          signature: validSignature,
        },
      }),
    );
    assert.equal(reusedChallenge.response.status, 412);
    assert.equal(reusedChallenge.body.error?.code, "STEP_UP_INVALID");

    const pinGrant = await invoke(
      stepUpVerify as Handler,
      makeRequest("POST", "/me/step-up/verify", {
        token,
        body: { action: "resetPin", resourceId: target.id, pin: "1234" },
      }),
    );
    assert.equal(pinGrant.response.status, 200);
    assertValid(validators.success.stepUpVerify, pinGrant.body, "pin verify success");

    const expiredChallenge = await invoke(
      stepUpChallenge as Handler,
      makeRequest("POST", "/me/step-up/challenge", {
        token,
        body: { action: "resetPin", resourceId: target.id },
      }),
    );
    const expiredData = expiredChallenge.body.data as unknown as {
      challengeId: string;
      nonce: string;
      expiresAt: string;
    };
    await prisma.step_up_challenge.update({
      where: { id: expiredData.challengeId },
      data: { expires_at: new Date(Date.now() - 1000) },
    });
    const expiredVerify = await invoke(
      stepUpVerify as Handler,
      makeRequest("POST", "/me/step-up/verify", {
        token,
        body: {
          action: "resetPin",
          resourceId: target.id,
          challengeId: expiredData.challengeId,
          signature: signPayload(
            expiredData.challengeId,
            expiredData.nonce,
            "resetPin",
            target.id,
            keys.privateKey,
          ),
        },
      }),
    );
    assert.equal(expiredVerify.response.status, 412);
    assert.equal(expiredVerify.body.error?.code, "STEP_UP_INVALID");

    const audits = await prisma.security_audit_log.findMany({
      where: { actor_id: { in: [admin.id, supervisor.id] } },
    });
    assert.ok(audits.length > 0);
    for (const audit of audits) {
      const serialized = JSON.stringify(audit.metadata ?? {});
      assert.ok(!serialized.includes(grantData.grant), "audit hides raw grant");
      assert.ok(!serialized.includes("1234"), "audit hides raw PIN");
    }
  });
});

test("T14-07 resetPin is admin-only, idempotent and audited", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, { role: "ADMIN" });
    const superAdmin = await createUser(prisma, orgId, { role: "SUPER_ADMIN" });
    const supervisor = await createUser(prisma, orgId, { role: "SUPERVISOR" });
    const target = await createUser(prisma, orgId, { role: "EMPLOYEE" });
    const secondTarget = await createUser(prisma, orgId, { role: "EMPLOYEE" });
    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: "T14 Other Organization" },
    });
    const otherOrgTarget = await createUser(prisma, otherOrgId, {
      role: "EMPLOYEE",
    });

    await prisma.step_up_credential.create({
      data: { user_id: target.id, pin_hash: await bcrypt.hash("1111", 4) },
    });
    await prisma.step_up_credential.create({
      data: { user_id: secondTarget.id, pin_hash: await bcrypt.hash("2222", 4) },
    });
    await prisma.step_up_credential.create({
      data: {
        user_id: otherOrgTarget.id,
        pin_hash: await bcrypt.hash("3333", 4),
      },
    });

    const adminToken = await loginUser(admin);
    await enrollPin(adminToken);
    const supervisorToken = await loginUser(supervisor);

    for (const forbiddenToken of [supervisorToken]) {
      const forbidden = await invoke(
        resetPin as Handler,
        makeRequest("POST", `/admin/users/${target.id}/step-up/reset`, {
          token: forbiddenToken,
          idempotencyKey: randomUUID(),
        }),
        { id: target.id },
      );
      assert.equal(forbidden.response.status, 403);
      assertValid(validators.error, forbidden.body, "forbidden resetPin");
      assert.equal(forbidden.body.error?.code, "FORBIDDEN");
    }

    const unauthenticated = await invoke(
      resetPin as Handler,
      makeRequest("POST", `/admin/users/${target.id}/step-up/reset`, {
        idempotencyKey: randomUUID(),
      }),
      { id: target.id },
    );
    assert.equal(unauthenticated.response.status, 401);
    assert.equal(unauthenticated.body.error?.code, "UNAUTHENTICATED");

    const missingGrant = await invoke(
      resetPin as Handler,
      makeRequest("POST", `/admin/users/${target.id}/step-up/reset`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
      }),
      { id: target.id },
    );
    assert.equal(missingGrant.response.status, 412);
    assertValid(validators.error, missingGrant.body, "missing grant");
    assert.equal(missingGrant.body.error?.code, "STEP_UP_REQUIRED");

    const missingIdempotency = await invoke(
      resetPin as Handler,
      makeRequest("POST", `/admin/users/${target.id}/step-up/reset`, {
        token: adminToken,
        stepUpGrant: "any",
      }),
      { id: target.id },
    );
    assert.equal(missingIdempotency.response.status, 400);
    assert.equal(missingIdempotency.body.error?.code, "VALIDATION_FAILED");

    const invalidUuid = await invoke(
      resetPin as Handler,
      makeRequest("POST", "/admin/users/not-a-uuid/step-up/reset", {
        token: adminToken,
        idempotencyKey: randomUUID(),
      }),
      { id: "not-a-uuid" },
    );
    assert.equal(invalidUuid.response.status, 400);
    assert.equal(invalidUuid.body.error?.code, "VALIDATION_FAILED");

    const grant = await issuePinGrant(adminToken, "resetPin", target.id);
    const key = randomUUID();
    const reset = await invoke(
      resetPin as Handler,
      makeRequest("POST", `/admin/users/${target.id}/step-up/reset`, {
        token: adminToken,
        idempotencyKey: key,
        stepUpGrant: grant.grant,
      }),
      { id: target.id },
    );
    assert.equal(reset.response.status, 200);
    assertValid(validators.success.resetPin, reset.body, "resetPin success");
    assert.deepEqual(reset.body.data, { ok: true });
    assert.equal(
      await prisma.step_up_credential.findUnique({ where: { user_id: target.id } }),
      null,
    );
    assert.ok(
      await prisma.step_up_credential.findUnique({
        where: { user_id: secondTarget.id },
      }),
    );

    const replayed = await invoke(
      resetPin as Handler,
      makeRequest("POST", `/admin/users/${target.id}/step-up/reset`, {
        token: adminToken,
        idempotencyKey: key,
        stepUpGrant: grant.grant,
      }),
      { id: target.id },
    );
    assert.equal(replayed.response.status, 200);
    assert.deepEqual(replayed.body, reset.body);
    const auditAllows = await prisma.security_audit_log.findMany({
      where: { action: "stepUp.pin.reset", result: "ALLOW" },
    });
    assert.equal(auditAllows.length, 1);
    assert.ok(auditAllows[0]?.metadata);

    const otherOrgGrant = await issuePinGrant(adminToken, "resetPin", otherOrgTarget.id);
    const otherOrgReset = await invoke(
      resetPin as Handler,
      makeRequest("POST", `/admin/users/${otherOrgTarget.id}/step-up/reset`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        stepUpGrant: otherOrgGrant.grant,
      }),
      { id: otherOrgTarget.id },
    );
    assert.equal(otherOrgReset.response.status, 404);
    assertValid(validators.error, otherOrgReset.body, "cross-org reset");
    assert.equal(otherOrgReset.body.error?.code, "NOT_FOUND");
    assert.ok(
      await prisma.step_up_credential.findUnique({
        where: { user_id: otherOrgTarget.id },
      }),
      "other org credential unchanged",
    );

    const superToken = await loginUser(superAdmin);
    await enrollPin(superToken);
    const superGrant = await issuePinGrant(superToken, "resetPin", secondTarget.id);
    const superReset = await invoke(
      resetPin as Handler,
      makeRequest("POST", `/admin/users/${secondTarget.id}/step-up/reset`, {
        token: superToken,
        idempotencyKey: randomUUID(),
        stepUpGrant: superGrant.grant,
      }),
      { id: secondTarget.id },
    );
    assert.equal(superReset.response.status, 200);
    assertValid(validators.success.resetPin, superReset.body, "super admin resetPin");
    assert.equal(
      await prisma.step_up_credential.findUnique({
        where: { user_id: secondTarget.id },
      }),
      null,
    );
  });
});
