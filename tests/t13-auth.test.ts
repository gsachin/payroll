import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test, { after } from "node:test";

import bcrypt from "bcryptjs";

import { GET as getAppConfig } from "../src/app/api/mobile/v1/app/config/route";
import { POST as login } from "../src/app/api/mobile/v1/auth/login/route";
import { POST as refresh } from "../src/app/api/mobile/v1/auth/refresh/route";
import { POST as logout } from "../src/app/api/mobile/v1/auth/logout/route";
import { POST as forgotPassword } from "../src/app/api/mobile/v1/auth/password/forgot/route";
import { POST as resetPassword } from "../src/app/api/mobile/v1/auth/password/reset/route";
import { POST as changePassword } from "../src/app/api/mobile/v1/me/password/route";
import { GET as getMe } from "../src/app/api/mobile/v1/me/route";
import { PATCH as updatePreferences } from "../src/app/api/mobile/v1/me/preferences/route";

import { resolveRequestSession } from "../src/server/domain/identity/service";
import { createTargetPrisma } from "../src/server/platform/db";
import { disconnectTargetPrisma } from "../src/server/platform/runtime";
import { createRouteHandler } from "../src/server/platform/route";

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

process.env.AUTH_SECRET ??= "t13-test-secret-0123456789abcdef";

function requireAdminUrl(): string {
  if (!adminUrl) {
    throw new Error(
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T13 tests",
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
  const name = `erp_t13_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
  fn: (context: {
    db: { name: string; url: string };
    prisma: TestPrisma;
    orgId: string;
  }) => Promise<T>,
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
      data: { id: orgId, name: "T13 Organization" },
    });
    return await fn({ db, prisma, orgId });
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
      getAppConfig: success("/app/config", "get"),
      login: success("/auth/login", "post"),
      refresh: success("/auth/refresh", "post"),
      logout: success("/auth/logout", "post"),
      forgotPassword: success("/auth/password/forgot", "post"),
      resetPassword: success("/auth/password/reset", "post"),
      changePassword: success("/me/password", "post"),
      getMe: success("/me", "get"),
      updatePreferences: success("/me/preferences", "patch"),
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
  mobile: string | null;
  password: string;
};

async function createUser(
  prisma: TestPrisma,
  orgId: string,
  options: {
    role?: string;
    fullName?: string;
    email?: string;
    mobile?: string | null;
    password?: string;
    status?: string;
    exitedOn?: Date | null;
    bankLast4?: string;
    idLast4?: string;
  } = {},
): Promise<TestUser> {
  const id = randomUUID();
  const email = options.email ?? `t13-${id}@example.test`;
  const password = options.password ?? "Password123!";
  const passwordHash = await bcrypt.hash(password, 4);
  await prisma.user_account.create({
    data: {
      id,
      org_id: orgId,
      role: options.role ?? "ADMIN",
      full_name: options.fullName ?? "T13 User",
      email,
      mobile: options.mobile ?? null,
      password_hash: passwordHash,
      status: options.status ?? "ACTIVE",
      exited_on: options.exitedOn ?? null,
      bank_last4: options.bankLast4 ?? null,
      id_last4: options.idLast4 ?? null,
    },
  });
  return { id, email, mobile: options.mobile ?? null, password };
}

function makeRequest(
  method: string,
  pathName: string,
  options: {
    token?: string;
    body?: unknown;
    idempotencyKey?: string;
    ip?: string;
  } = {},
): Request {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-forwarded-for": options.ip ?? "203.0.113.10",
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

type Tokens = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
};

async function callLogin(
  identifier: string,
  password: string,
  deviceId = "device-1",
  ip = "203.0.113.10",
) {
  const response = await login(
    makeRequest("POST", "/auth/login", {
      body: { identifier, password, deviceId, sharedDevice: false },
      ip,
    }),
  );
  const body = await response.json();
  return { response, body, tokens: body?.data as Tokens | undefined };
}

async function callRefresh(
  refreshToken: string,
  deviceId = "device-1",
  ip = "203.0.113.10",
) {
  const response = await refresh(
    makeRequest("POST", "/auth/refresh", {
      body: { refreshToken, deviceId },
      ip,
    }),
  );
  const body = await response.json();
  return { response, body, tokens: body?.data as Tokens | undefined };
}

test("T13-01 archived or exited user cannot sign in or refresh", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const archivedUser = await createUser(prisma, orgId, {
      fullName: "Archived User",
    });
    const archivedLogin = await callLogin(
      archivedUser.email,
      archivedUser.password,
    );
    assert.equal(archivedLogin.response.status, 200);
    assertValid(
      validators.success.login,
      archivedLogin.body,
      "archived user initial login",
    );
    assert.ok(archivedLogin.tokens?.refreshToken);

    await prisma.user_account.update({
      where: { id: archivedUser.id },
      data: { status: "ARCHIVED" },
    });

    const archivedLoginAgain = await callLogin(
      archivedUser.email,
      archivedUser.password,
    );
    assert.equal(archivedLoginAgain.response.status, 401);
    assertValid(
      validators.error,
      archivedLoginAgain.body,
      "archived login error",
    );
    assert.equal(archivedLoginAgain.body.error.code, "UNAUTHENTICATED");
    assert.equal(archivedLoginAgain.body.error.message, "Invalid credentials.");

    const archivedRefresh = await callRefresh(
      archivedLogin.tokens!.refreshToken,
    );
    assert.equal(archivedRefresh.response.status, 401);
    assertValid(validators.error, archivedRefresh.body, "archived refresh error");
    assert.equal(archivedRefresh.body.error.code, "UNAUTHENTICATED");

    const sessions = await prisma.device_session.findMany({
      where: { user_id: archivedUser.id },
    });
    assert.equal(sessions.length, 1);
    assert.ok(sessions[0].revoked_at, "archived session is revoked");

    const exitedUser = await createUser(prisma, orgId, {
      fullName: "Exited User",
    });
    const exitedLogin = await callLogin(exitedUser.email, exitedUser.password);
    assert.equal(exitedLogin.response.status, 200);
    assert.ok(exitedLogin.tokens?.refreshToken);

    await prisma.user_account.update({
      where: { id: exitedUser.id },
      data: { exited_on: new Date("2020-01-01T00:00:00.000Z") },
    });

    const exitedLoginAgain = await callLogin(
      exitedUser.email,
      exitedUser.password,
    );
    assert.equal(exitedLoginAgain.response.status, 401);
    assert.equal(exitedLoginAgain.body.error.code, "UNAUTHENTICATED");

    const exitedRefresh = await callRefresh(exitedLogin.tokens!.refreshToken);
    assert.equal(exitedRefresh.response.status, 401);
    assert.equal(exitedRefresh.body.error.code, "UNAUTHENTICATED");
    const exitedSessions = await prisma.device_session.findMany({
      where: { user_id: exitedUser.id },
    });
    assert.ok(exitedSessions[0].revoked_at, "exited session is revoked");
  });
});

test("T13-02 demoted user loses access on next request", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const user = await createUser(prisma, orgId, { role: "ADMIN" });
    const signedIn = await callLogin(user.email, user.password);
    assert.equal(signedIn.response.status, 200);
    const accessToken = signedIn.tokens!.accessToken;

    const adminOnly = createRouteHandler(
      {
        action: "test.adminOnly",
        auth: "required",
        roles: ["ADMIN"],
        handler: async ({ actor }) => ({ data: { ok: true, role: actor?.role } }),
      },
      {
        prisma,
        resolveSession: (request) => resolveRequestSession(prisma, request),
      },
    );

    const allowed = await adminOnly(
      makeRequest("GET", "/test/admin", { token: accessToken }),
    );
    assert.equal(allowed.status, 200);

    const meBefore = await getMe(
      makeRequest("GET", "/me", { token: accessToken }),
    );
    assert.equal(meBefore.status, 200);
    const meBeforeBody = await meBefore.json();
    assert.equal(meBeforeBody.data.role, "ADMIN");

    await prisma.user_account.update({
      where: { id: user.id },
      data: { role: "VIEWER" },
    });

    const denied = await adminOnly(
      makeRequest("GET", "/test/admin", { token: accessToken }),
    );
    const deniedBody = await denied.json();
    assert.equal(denied.status, 403);
    assertValid(validators.error, deniedBody, "demoted request error");
    assert.equal(deniedBody.error.code, "FORBIDDEN");

    const meAfter = await getMe(
      makeRequest("GET", "/me", { token: accessToken }),
    );
    const meAfterBody = await meAfter.json();
    assert.equal(meAfter.status, 200);
    assert.equal(meAfterBody.data.role, "VIEWER");
  });
});

test("T13-03 reused refresh token revokes the family", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const user = await createUser(prisma, orgId);
    const signedIn = await callLogin(user.email, user.password);
    assert.equal(signedIn.response.status, 200);

    const first = await callRefresh(signedIn.tokens!.refreshToken);
    assert.equal(first.response.status, 200);
    assertValid(validators.success.refresh, first.body, "first refresh");
    assert.notEqual(
      first.tokens!.refreshToken,
      signedIn.tokens!.refreshToken,
    );

    const second = await callRefresh(first.tokens!.refreshToken);
    assert.equal(second.response.status, 200);
    assert.notEqual(second.tokens!.refreshToken, first.tokens!.refreshToken);

    const reused = await callRefresh(signedIn.tokens!.refreshToken);
    assert.equal(reused.response.status, 401);
    assertValid(validators.error, reused.body, "reused refresh error");
    assert.equal(reused.body.error.code, "UNAUTHENTICATED");

    const sessions = await prisma.device_session.findMany({
      where: { user_id: user.id },
    });
    assert.ok(sessions.length > 0);
    for (const session of sessions) {
      assert.ok(session.revoked_at, "session family is revoked");
    }

    const afterReuse = await callRefresh(second.tokens!.refreshToken);
    assert.equal(afterReuse.response.status, 401);
    assert.equal(afterReuse.body.error.code, "UNAUTHENTICATED");
  });
});

test("T13-04 lost refresh response is recoverable once within 60s", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const user = await createUser(prisma, orgId);
    const signedIn = await callLogin(user.email, user.password);
    assert.equal(signedIn.response.status, 200);

    const lost = await callRefresh(signedIn.tokens!.refreshToken);
    assert.equal(lost.response.status, 200);
    const lostToken = lost.tokens!.refreshToken;

    const recovered = await callRefresh(signedIn.tokens!.refreshToken);
    assert.equal(recovered.response.status, 200);
    assertValid(
      validators.success.refresh,
      recovered.body,
      "grace refresh",
    );
    assert.notEqual(recovered.tokens!.refreshToken, lostToken);
    assert.notEqual(
      recovered.tokens!.refreshToken,
      signedIn.tokens!.refreshToken,
    );

    const rotatedRecovered = await callRefresh(
      recovered.tokens!.refreshToken,
    );
    assert.equal(rotatedRecovered.response.status, 200);

    const reusedAgain = await callRefresh(signedIn.tokens!.refreshToken);
    assert.equal(reusedAgain.response.status, 401);
    assert.equal(reusedAgain.body.error.code, "UNAUTHENTICATED");

    const afterRevoke = await callRefresh(
      rotatedRecovered.tokens!.refreshToken,
    );
    assert.equal(afterRevoke.response.status, 401);

    const staleUser = await createUser(prisma, orgId);
    const staleLogin = await callLogin(staleUser.email, staleUser.password);
    assert.equal(staleLogin.response.status, 200);
    const staleRotated = await callRefresh(staleLogin.tokens!.refreshToken);
    assert.equal(staleRotated.response.status, 200);
    await prisma.device_session.updateMany({
      where: { user_id: staleUser.id },
      data: { rotated_at: new Date(Date.now() - 61_000) },
    });
    const staleReplay = await callRefresh(staleLogin.tokens!.refreshToken);
    assert.equal(staleReplay.response.status, 401);
    assert.equal(staleReplay.body.error.code, "UNAUTHENTICATED");
  });
});

test("T13-05 getAppConfig, getMe, updatePreferences and logout", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const user = await createUser(prisma, orgId, {
      fullName: "Me User",
      mobile: "+919876543210",
      bankLast4: "4321",
      idLast4: "8765",
      role: "SUPERVISOR",
    });
    const previousMin = process.env.MOBILE_MIN_VERSION_CODE;
    const previousLatest = process.env.MOBILE_LATEST_VERSION_CODE;
    process.env.MOBILE_MIN_VERSION_CODE = "5";
    process.env.MOBILE_LATEST_VERSION_CODE = "9";
    try {
      const config = await getAppConfig(
        makeRequest("GET", "/app/config"),
      );
      const configBody = await config.json();
      assert.equal(config.status, 200);
      assertValid(
        validators.success.getAppConfig,
        configBody,
        "app config",
      );
      assert.deepEqual(configBody.data, {
        minVersionCode: 5,
        latestVersionCode: 9,
      });
    } finally {
      if (previousMin === undefined) {
        delete process.env.MOBILE_MIN_VERSION_CODE;
      } else {
        process.env.MOBILE_MIN_VERSION_CODE = previousMin;
      }
      if (previousLatest === undefined) {
        delete process.env.MOBILE_LATEST_VERSION_CODE;
      } else {
        process.env.MOBILE_LATEST_VERSION_CODE = previousLatest;
      }
    }

    const unauthenticatedMe = await getMe(makeRequest("GET", "/me"));
    const unauthenticatedMeBody = await unauthenticatedMe.json();
    assert.equal(unauthenticatedMe.status, 401);
    assertValid(
      validators.error,
      unauthenticatedMeBody,
      "unauthenticated me",
    );

    const signedIn = await callLogin(user.email, user.password);
    assert.equal(signedIn.response.status, 200);
    const accessToken = signedIn.tokens!.accessToken;

    const me = await getMe(
      makeRequest("GET", "/me", { token: accessToken }),
    );
    const meBody = await me.json();
    assert.equal(me.status, 200);
    assertValid(validators.success.getMe, meBody, "getMe");
    assert.equal(meBody.data.id, user.id);
    assert.equal(meBody.data.fullName, "Me User");
    assert.equal(meBody.data.role, "SUPERVISOR");
    assert.equal(meBody.data.orgName, "T13 Organization");
    assert.equal(meBody.data.mobile, "+919876543210");
    assert.equal(meBody.data.bankLast4, "4321");
    assert.equal(meBody.data.idLast4, "8765");

    const missingKey = await updatePreferences(
      makeRequest("PATCH", "/me/preferences", {
        token: accessToken,
        body: { locale: "hi", notificationPrefs: { push: true } },
      }),
    );
    const missingKeyBody = await missingKey.json();
    assert.equal(missingKey.status, 400);
    assertValid(validators.error, missingKeyBody, "preferences missing key");
    assert.equal(missingKeyBody.error.code, "VALIDATION_FAILED");

    const key = randomUUID();
    const prefs = await updatePreferences(
      makeRequest("PATCH", "/me/preferences", {
        token: accessToken,
        idempotencyKey: key,
        body: { locale: "hi", notificationPrefs: { push: true, email: false } },
      }),
    );
    const prefsBody = await prefs.json();
    assert.equal(prefs.status, 200);
    assertValid(validators.success.updatePreferences, prefsBody, "prefs");
    assert.deepEqual(prefsBody.data, {
      locale: "hi",
      notificationPrefs: { push: true, email: false },
    });

    const replayed = await updatePreferences(
      makeRequest("PATCH", "/me/preferences", {
        token: accessToken,
        idempotencyKey: key,
        body: { locale: "hi", notificationPrefs: { push: true, email: false } },
      }),
    );
    const replayedBody = await replayed.json();
    assert.equal(replayed.status, 200);
    assert.deepEqual(replayedBody, prefsBody);
    assert.equal(
      await prisma.user_preference.count({ where: { user_id: user.id } }),
      1,
    );

    const out = await logout(
      makeRequest("POST", "/auth/logout", { token: accessToken }),
    );
    const outBody = await out.json();
    assert.equal(out.status, 200);
    assertValid(validators.success.logout, outBody, "logout");
    assert.deepEqual(outBody.data, { ok: true });

    const afterLogout = await getMe(
      makeRequest("GET", "/me", { token: accessToken }),
    );
    const afterLogoutBody = await afterLogout.json();
    assert.equal(afterLogout.status, 401);
    assertValid(validators.error, afterLogoutBody, "after logout");
    assert.equal(afterLogoutBody.error.code, "UNAUTHENTICATED");
  });
});

test("T13-06 forgotPassword and resetPassword are single-use and generic", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const user = await createUser(prisma, orgId);
    const signedIn = await callLogin(user.email, user.password);
    assert.equal(signedIn.response.status, 200);
    const oldAccessToken = signedIn.tokens!.accessToken;

    const unknown = await forgotPassword(
      makeRequest("POST", "/auth/password/forgot", {
        body: { identifier: "missing@example.test" },
        ip: "203.0.113.21",
      }),
    );
    const unknownBody = await unknown.json();
    assert.equal(unknown.status, 200);
    assertValid(
      validators.success.forgotPassword,
      unknownBody,
      "forgot unknown",
    );
    assert.deepEqual(unknownBody.data, { ok: true });

    const forgot = await forgotPassword(
      makeRequest("POST", "/auth/password/forgot", {
        body: { identifier: user.email },
        ip: "203.0.113.22",
      }),
    );
    const forgotBody = await forgot.json();
    assert.equal(forgot.status, 200);
    assertValid(validators.success.forgotPassword, forgotBody, "forgot known");
    assert.deepEqual(forgotBody.data, { ok: true });

    const outbox = await prisma.outbox_event.findFirst({
      where: { org_id: orgId, event_type: "auth.password_reset.requested" },
      orderBy: { available_at: "desc" },
    });
    assert.ok(outbox, "reset outbox event was written");
    const payload = outbox!.payload as { token?: string };
    assert.ok(payload.token, "reset token is present in outbox payload");

    const tokenRows = await prisma.password_reset_token.findMany({
      where: { user_id: user.id },
    });
    assert.equal(tokenRows.length, 1);
    assert.equal(
      tokenRows[0].token_hash,
      createHash("sha256").update(payload.token!).digest("hex"),
    );
    assert.notEqual(tokenRows[0].token_hash, payload.token);

    const invalidReset = await resetPassword(
      makeRequest("POST", "/auth/password/reset", {
        body: { token: "not-a-real-token", newPassword: "NewPassword123!" },
        ip: "203.0.113.23",
      }),
    );
    const invalidResetBody = await invalidReset.json();
    assert.equal(invalidReset.status, 400);
    assertValid(validators.error, invalidResetBody, "invalid reset");
    assert.equal(invalidResetBody.error.code, "VALIDATION_FAILED");

    const reset = await resetPassword(
      makeRequest("POST", "/auth/password/reset", {
        body: { token: payload.token!, newPassword: "NewPassword123!" },
        ip: "203.0.113.24",
      }),
    );
    const resetBody = await reset.json();
    assert.equal(reset.status, 200);
    assertValid(validators.success.resetPassword, resetBody, "reset");
    assert.deepEqual(resetBody.data, { ok: true });

    const oldPasswordLogin = await callLogin(user.email, user.password);
    assert.equal(oldPasswordLogin.response.status, 401);

    const newPasswordLogin = await callLogin(user.email, "NewPassword123!");
    assert.equal(newPasswordLogin.response.status, 200);
    assertValid(
      validators.success.login,
      newPasswordLogin.body,
      "login after reset",
    );

    const reuseReset = await resetPassword(
      makeRequest("POST", "/auth/password/reset", {
        body: { token: payload.token!, newPassword: "AnotherPassword123!" },
        ip: "203.0.113.25",
      }),
    );
    const reuseResetBody = await reuseReset.json();
    assert.equal(reuseReset.status, 400);
    assert.equal(reuseResetBody.error.code, "VALIDATION_FAILED");

    const oldSession = await getMe(
      makeRequest("GET", "/me", { token: oldAccessToken }),
    );
    assert.equal(oldSession.status, 401);
  });
});

test("T13-07 changePassword revokes other sessions and keeps current", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const user = await createUser(prisma, orgId);
    const firstLogin = await callLogin(
      user.email,
      user.password,
      "device-a",
      "203.0.113.31",
    );
    assert.equal(firstLogin.response.status, 200);
    const secondLogin = await callLogin(
      user.email,
      user.password,
      "device-b",
      "203.0.113.32",
    );
    assert.equal(secondLogin.response.status, 200);

    const wrongCurrent = await changePassword(
      makeRequest("POST", "/me/password", {
        token: firstLogin.tokens!.accessToken,
        body: {
          currentPassword: "WrongPassword!",
          newPassword: "NewPassword123!",
        },
      }),
    );
    const wrongBody = await wrongCurrent.json();
    assert.equal(wrongCurrent.status, 400);
    assertValid(validators.error, wrongBody, "wrong current password");
    assert.equal(wrongBody.error.code, "VALIDATION_FAILED");
    assert.equal(wrongBody.error.fields[0].path, "currentPassword");

    const changed = await changePassword(
      makeRequest("POST", "/me/password", {
        token: firstLogin.tokens!.accessToken,
        body: {
          currentPassword: user.password,
          newPassword: "NewPassword123!",
        },
      }),
    );
    const changedBody = await changed.json();
    assert.equal(changed.status, 200);
    assertValid(
      validators.success.changePassword,
      changedBody,
      "change password",
    );
    assert.deepEqual(changedBody.data, { ok: true });

    const currentSession = await getMe(
      makeRequest("GET", "/me", { token: firstLogin.tokens!.accessToken }),
    );
    assert.equal(currentSession.status, 200);

    const otherSession = await getMe(
      makeRequest("GET", "/me", { token: secondLogin.tokens!.accessToken }),
    );
    assert.equal(otherSession.status, 401);

    const oldLogin = await callLogin(user.email, user.password);
    assert.equal(oldLogin.response.status, 401);

    const newLogin = await callLogin(user.email, "NewPassword123!");
    assert.equal(newLogin.response.status, 200);
  });
});

test("T13-08 login and reset are rate-limited", async () => {
  await withFreshDatabase(async ({ orgId, prisma }) => {
    const user = await createUser(prisma, orgId);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const failed = await callLogin(
        user.email,
        "WrongPassword!",
        "device-1",
        "203.0.113.41",
      );
      assert.equal(failed.response.status, 401);
      assert.equal(failed.body.error.code, "UNAUTHENTICATED");
    }
    const limited = await callLogin(
      user.email,
      user.password,
      "device-1",
      "203.0.113.41",
    );
    const limitedBody = limited.body;
    assert.equal(limited.response.status, 429);
    assertValid(validators.error, limitedBody, "login rate limit");
    assert.equal(limitedBody.error.code, "RATE_LIMITED");

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const badReset = await resetPassword(
        makeRequest("POST", "/auth/password/reset", {
          body: { token: `bad-token-${attempt}`, newPassword: "NewPassword123!" },
          ip: "203.0.113.42",
        }),
      );
      assert.equal(badReset.status, 400);
    }
    const limitedReset = await resetPassword(
      makeRequest("POST", "/auth/password/reset", {
        body: { token: "bad-token-final", newPassword: "NewPassword123!" },
        ip: "203.0.113.42",
      }),
    );
    const limitedResetBody = await limitedReset.json();
    assert.equal(limitedReset.status, 429);
    assertValid(validators.error, limitedResetBody, "reset rate limit");
    assert.equal(limitedResetBody.error.code, "RATE_LIMITED");
  });
});
