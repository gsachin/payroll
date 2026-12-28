import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomInt, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test, { after } from "node:test";

import bcrypt from "bcryptjs";

import {
  GET as listPeople,
  POST as createPerson,
} from "../src/app/api/mobile/v1/people/route";
import {
  DELETE as deleteTestPerson,
  GET as getPerson,
  PATCH as updatePerson,
} from "../src/app/api/mobile/v1/people/[id]/route";
import { POST as archivePerson } from "../src/app/api/mobile/v1/people/[id]/archive/route";
import { GET as getMe } from "../src/app/api/mobile/v1/me/route";
import { POST as login } from "../src/app/api/mobile/v1/auth/login/route";
import { POST as setPin } from "../src/app/api/mobile/v1/me/step-up/pin/route";
import { POST as stepUpVerify } from "../src/app/api/mobile/v1/me/step-up/verify/route";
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

process.env.AUTH_SECRET ??= "t22-test-secret-0123456789abcdef";
process.env.PII_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");

const ROLES = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "EMPLOYEE",
  "VIEWER",
] as const;
type TestRole = (typeof ROLES)[number];
const ALLOWED_READ_ROLES: readonly TestRole[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "VIEWER",
];
const FORBIDDEN_WRITE_ROLES: readonly TestRole[] = [
  "SUPERVISOR",
  "EMPLOYEE",
  "VIEWER",
];

const BANK_NUMBER = "123456789012";
const ID_NUMBER = "234567890123";
const BANK_LAST4 = "9012";
const ID_LAST4 = "0123";

after(async () => {
  await disconnectTargetPrisma();
});

function requireAdminUrl(): string {
  if (!adminUrl) {
    throw new Error(
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T22 tests",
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
  const name = `erp_t22_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
      data: { id: orgId, name: `T22 Organization ${orgId}` },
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
};

async function createUser(
  prisma: TestPrisma,
  orgId: string,
  role: TestRole,
  password = "Password123!",
): Promise<TestUser> {
  const id = randomUUID();
  const email = `t22-${id}@example.test`;
  await prisma.user_account.create({
    data: {
      id,
      org_id: orgId,
      role,
      full_name: `T22 ${role}`,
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
  return { id, email, password };
}

async function seedRoleTokens(
  prisma: TestPrisma,
  orgId: string,
): Promise<{
  users: Map<TestRole, TestUser>;
  tokens: Map<TestRole, string>;
}> {
  const users = new Map<TestRole, TestUser>();
  const tokens = new Map<TestRole, string>();
  for (const role of ROLES) {
    const user = await createUser(prisma, orgId, role);
    users.set(role, user);
    tokens.set(role, await loginUser(user));
  }
  return { users, tokens };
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
      listPeople: success("/people", "get"),
      createPerson: success("/people", "post"),
      getPerson: success("/people/{id}", "get"),
      updatePerson: success("/people/{id}", "patch"),
      deleteTestPerson: success("/people/{id}", "delete"),
      archivePerson: success("/people/{id}/archive", "post"),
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
    "x-forwarded-for": "203.0.113.72",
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
  return (result.body.data as { grant: string }).grant;
}

type PersonDto = {
  id: string;
  fullName: string;
  role: TestRole;
  email?: string;
  mobile?: string;
  status: "ACTIVE" | "INACTIVE" | "ARCHIVED";
  joinedOn?: string;
  exitedOn?: string;
  bankLast4?: string;
  idLast4?: string;
  version: number;
};

function uniqueMobile(): string {
  return `9${randomInt(0, 1_000_000_000).toString().padStart(9, "0")}`;
}

function personBody(overrides: Record<string, unknown> = {}) {
  return {
    fullName: `T22 Person ${randomUUID().slice(0, 8)}`,
    role: "EMPLOYEE",
    email: `person-${randomUUID()}@example.test`,
    mobile: uniqueMobile(),
    joinedOn: "2026-01-15",
    bankAccountName: "Secret Holder",
    bankAccountNumber: BANK_NUMBER,
    bankIfsc: "HDFC0001234",
    idNumber: ID_NUMBER,
    address: "1 Test Street",
    ...overrides,
  };
}

function personBodyWithout(...keys: string[]): Record<string, unknown> {
  const body: Record<string, unknown> = { ...personBody() };
  for (const key of keys) delete body[key];
  return body;
}

async function createPersonOk(
  token: string,
  overrides: Record<string, unknown> = {},
  idempotencyKey = randomUUID(),
): Promise<PersonDto> {
  const created = await invoke(
    createPerson as Handler,
    makeRequest("POST", "/people", {
      token,
      idempotencyKey,
      body: personBody(overrides),
    }),
  );
  assert.equal(
    created.response.status,
    200,
    `createPerson failed: ${JSON.stringify(created.body)}`,
  );
  assertValid(validators.success.createPerson, created.body, "createPerson");
  return (created.body as { data: PersonDto }).data;
}

function responseText(result: ApiResult): string {
  return JSON.stringify(result.body);
}

function assertNoFullSensitive(value: string, label: string) {
  assert.equal(
    value.includes(BANK_NUMBER),
    false,
    `${label} must not contain the full bank number`,
  );
  assert.equal(
    value.includes(ID_NUMBER),
    false,
    `${label} must not contain the full ID number`,
  );
}

async function captureConsole<T>(
  fn: () => Promise<T>,
): Promise<{ result: T; logs: string[] }> {
  const logs: string[] = [];
  const originalLog = console.log;
  const originalError = console.error;
  const originalWarn = console.warn;
  console.log = (...args: unknown[]) => {
    logs.push(args.map((arg) => safeStringify(arg)).join(" "));
  };
  console.error = (...args: unknown[]) => {
    logs.push(args.map((arg) => safeStringify(arg)).join(" "));
  };
  console.warn = (...args: unknown[]) => {
    logs.push(args.map((arg) => safeStringify(arg)).join(" "));
  };
  try {
    const result = await fn();
    return { result, logs };
  } finally {
    console.log = originalLog;
    console.error = originalError;
    console.warn = originalWarn;
  }
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

test("T22-01 no response or log contains a full bank or ID number", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    await enrollPin(token);

    const responses: string[] = [];
    await captureConsole(async () => {
      const created = await invoke(
        createPerson as Handler,
        makeRequest("POST", "/people", {
          token,
          idempotencyKey: randomUUID(),
          body: personBody({
            fullName: "Sensitive Person",
            bankAccountNumber: BANK_NUMBER,
            idNumber: ID_NUMBER,
          }),
        }),
      );
      assert.equal(created.response.status, 200, JSON.stringify(created.body));
      assertValid(validators.success.createPerson, created.body, "create sensitive");
      responses.push(responseText(created));
      const person = (created.body as { data: PersonDto }).data;
      assert.equal(person.bankLast4, BANK_LAST4);
      assert.equal(person.idLast4, ID_LAST4);
      assertNoFullSensitive(responseText(created), "createPerson response");
      assert.equal(responseText(created).includes("password"), false);
      assert.equal(responseText(created).includes("inviteToken"), false);

      const listed = await invoke(
        listPeople as Handler,
        makeRequest("GET", "/people", { token }),
      );
      assert.equal(listed.response.status, 200, JSON.stringify(listed.body));
      assertValid(validators.success.listPeople, listed.body, "list sensitive");
      responses.push(responseText(listed));
      assertNoFullSensitive(responseText(listed), "listPeople response");

      const read = await invoke(
        getPerson as Handler,
        makeRequest("GET", `/people/${person.id}`, { token }),
        { id: person.id },
      );
      assert.equal(read.response.status, 200, JSON.stringify(read.body));
      assertValid(validators.success.getPerson, read.body, "get sensitive");
      responses.push(responseText(read));
      assertNoFullSensitive(responseText(read), "getPerson response");

      const updateGrant = await issuePinGrant(token, "updatePerson", person.id);
      const updated = await invoke(
        updatePerson as Handler,
        makeRequest("PATCH", `/people/${person.id}`, {
          token,
          idempotencyKey: randomUUID(),
          stepUpGrant: updateGrant,
          body: { fullName: "Updated Sensitive Person", version: 1 },
        }),
        { id: person.id },
      );
      assert.equal(updated.response.status, 200, JSON.stringify(updated.body));
      assertValid(validators.success.updatePerson, updated.body, "update sensitive");
      responses.push(responseText(updated));
      assertNoFullSensitive(responseText(updated), "updatePerson response");

      const deleteTarget = await createPersonOk(token, {
        fullName: "Zero History Delete",
        bankAccountNumber: BANK_NUMBER,
        idNumber: ID_NUMBER,
      });
      const deleteGrant = await issuePinGrant(
        token,
        "deleteTestPerson",
        deleteTarget.id,
      );
      const deleted = await invoke(
        deleteTestPerson as Handler,
        makeRequest("DELETE", `/people/${deleteTarget.id}`, {
          token,
          idempotencyKey: randomUUID(),
          stepUpGrant: deleteGrant,
        }),
        { id: deleteTarget.id },
      );
      assert.equal(deleted.response.status, 200, JSON.stringify(deleted.body));
      assertValid(
        validators.success.deleteTestPerson,
        deleted.body,
        "delete sensitive",
      );
      responses.push(responseText(deleted));
      assertNoFullSensitive(responseText(deleted), "deleteTestPerson response");

      const archiveGrant = await issuePinGrant(
        token,
        "archivePerson",
        person.id,
      );
      const archived = await invoke(
        archivePerson as Handler,
        makeRequest("POST", `/people/${person.id}/archive`, {
          token,
          idempotencyKey: randomUUID(),
          stepUpGrant: archiveGrant,
          body: { reason: "Archive test", version: 2 },
        }),
        { id: person.id },
      );
      assert.equal(archived.response.status, 200, JSON.stringify(archived.body));
      assertValid(
        validators.success.archivePerson,
        archived.body,
        "archive sensitive",
      );
      responses.push(responseText(archived));
      assertNoFullSensitive(responseText(archived), "archivePerson response");

      const invalid = await invoke(
        createPerson as Handler,
        makeRequest("POST", "/people", {
          token,
          idempotencyKey: randomUUID(),
          body: personBody({
            bankAccountNumber: BANK_NUMBER,
            idNumber: ID_NUMBER,
            bankIfsc: "BADIFSC",
          }),
        }),
      );
      assert.equal(invalid.response.status, 400, JSON.stringify(invalid.body));
      assertValid(validators.error, invalid.body, "invalid sensitive create");
      responses.push(responseText(invalid));
      assertNoFullSensitive(responseText(invalid), "validation error response");
    });

    for (const response of responses) {
      assertNoFullSensitive(response, "captured response");
    }

    const stored = await prisma.user_account.findFirstOrThrow({
      where: { org_id: orgId, full_name: "Updated Sensitive Person" },
      select: {
        bank_account_name_enc: true,
        bank_account_no_enc: true,
        bank_ifsc_enc: true,
        bank_last4: true,
        id_number_enc: true,
        id_last4: true,
      },
    });
    assert.ok(stored.bank_account_no_enc, "bank number ciphertext is stored");
    assert.ok(stored.id_number_enc, "ID number ciphertext is stored");
    assert.ok(stored.bank_account_name_enc, "bank name ciphertext is stored");
    assert.ok(stored.bank_ifsc_enc, "IFSC ciphertext is stored");
    assert.equal(stored.bank_last4, BANK_LAST4);
    assert.equal(stored.id_last4, ID_LAST4);
    const bankBytes = Buffer.from(stored.bank_account_no_enc);
    const idBytes = Buffer.from(stored.id_number_enc);
    assert.equal(bankBytes.toString("utf8").includes(BANK_NUMBER), false);
    assert.equal(idBytes.toString("utf8").includes(ID_NUMBER), false);
    assert.equal(bankBytes.includes(Buffer.from(BANK_NUMBER)), false);
    assert.equal(idBytes.includes(Buffer.from(ID_NUMBER)), false);
    assert.equal(bankBytes.length > BANK_NUMBER.length, true);
    assert.equal(idBytes.length > ID_NUMBER.length, true);

    const audits = await prisma.security_audit_log.findMany({
      where: { org_id: orgId },
      select: { metadata: true },
    });
    for (const audit of audits) {
      assertNoFullSensitive(JSON.stringify(audit.metadata ?? null), "audit metadata");
    }
  });
});

test("T22-02 delete with history returns HAS_HISTORY", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    await enrollPin(token);
    const person = await createPersonOk(token, { fullName: "History Person" });

    await prisma.advance.create({
      data: {
        org_id: orgId,
        employee_id: person.id,
        amount_paise: BigInt(1000),
        given_on: new Date("2026-01-20T00:00:00.000Z"),
        created_by: admin.id,
      },
    });

    const grant = await issuePinGrant(token, "deleteTestPerson", person.id);
    const deleted = await invoke(
      deleteTestPerson as Handler,
      makeRequest("DELETE", `/people/${person.id}`, {
        token,
        idempotencyKey: randomUUID(),
        stepUpGrant: grant,
      }),
      { id: person.id },
    );
    assert.equal(deleted.response.status, 409, JSON.stringify(deleted.body));
    assertValid(validators.error, deleted.body, "delete with history");
    assert.equal(deleted.body.error?.code, "HAS_HISTORY");
    assert.equal(deleted.body.data, undefined);

    const stillThere = await prisma.user_account.findUnique({
      where: { id: person.id },
    });
    assert.ok(stillThere, "person with history is not deleted");
    assert.equal(
      await prisma.advance.count({ where: { employee_id: person.id } }),
      1,
    );
    const deny = await prisma.security_audit_log.findFirst({
      where: {
        org_id: orgId,
        action: "people.delete",
        entity_id: person.id,
        result: "DENY",
      },
    });
    assert.ok(deny, "history denial is audited");
    assert.equal(
      (deny.metadata as { reason?: string } | null)?.reason,
      "has_history",
    );
  });
});

test("T22-03 employee cannot read another person", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const adminToken = await loginUser(admin);
    const employeeToken = await loginUser(employee);
    const target = await createPersonOk(adminToken, {
      fullName: "Private Target",
    });

    const read = await invoke(
      getPerson as Handler,
      makeRequest("GET", `/people/${target.id}`, { token: employeeToken }),
      { id: target.id },
    );
    assert.equal(read.response.status, 403, JSON.stringify(read.body));
    assertValid(validators.error, read.body, "employee getPerson forbidden");
    assert.equal(read.body.error?.code, "FORBIDDEN");
    assert.equal(read.body.data, undefined);
    assert.equal(responseText(read).includes("Private Target"), false);
    assertNoFullSensitive(responseText(read), "employee getPerson response");

    const listed = await invoke(
      listPeople as Handler,
      makeRequest("GET", "/people", { token: employeeToken }),
    );
    assert.equal(listed.response.status, 403, JSON.stringify(listed.body));
    assertValid(validators.error, listed.body, "employee listPeople forbidden");
    assert.equal(listed.body.error?.code, "FORBIDDEN");
    assert.equal(listed.body.data, undefined);
  });
});

test("T22 listPeople and getPerson cover roles, masking, validation, scope, pagination and audit", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const { users, tokens } = await seedRoleTokens(prisma, orgId);
    const adminToken = tokens.get("ADMIN")!;
    const asha = await createPersonOk(adminToken, {
      fullName: "Asha Patil",
      role: "EMPLOYEE",
    });
    const ravi = await createPersonOk(adminToken, {
      fullName: "Ravi Kumar",
      role: "SUPERVISOR",
    });

    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T22 Other ${otherOrgId}` },
    });
    const otherAdmin = await createUser(prisma, otherOrgId, "ADMIN");
    const otherToken = await loginUser(otherAdmin);
    const otherPerson = await createPersonOk(otherToken, {
      fullName: "Other Org Person",
      role: "EMPLOYEE",
    });
    assert.equal(
      await prisma.user_account.count({ where: { org_id: otherOrgId } }),
      2,
    );

    for (const role of ALLOWED_READ_ROLES) {
      const token = tokens.get(role)!;
      const listed = await invoke(
        listPeople as Handler,
        makeRequest("GET", "/people?limit=2", { token }),
      );
      assert.equal(
        listed.response.status,
        200,
        `${role} listPeople: ${JSON.stringify(listed.body)}`,
      );
      assertValid(validators.success.listPeople, listed.body, `${role} list`);
      const data = (listed.body as { data: PersonDto[] }).data;
      assert.equal(data.length, 2);
      assert.equal(listed.body.meta?.hasMore, true);
      assert.ok(listed.body.meta?.nextCursor);
      assert.equal(
        data.some((person) => person.id === otherPerson.id),
        false,
        "other org person is not listed",
      );
      assertNoFullSensitive(responseText(listed), `${role} listPeople`);
      for (const person of data) {
        assert.equal("bankAccountNumber" in person, false);
        assert.equal("idNumber" in person, false);
        assert.equal("bankIfsc" in person, false);
      }
    }

    const allIds: string[] = [];
    let cursor: string | undefined;
    for (let pageNo = 0; pageNo < 10; pageNo += 1) {
      const query = new URLSearchParams({ limit: "2" });
      if (cursor) query.set("cursor", cursor);
      const page = await invoke(
        listPeople as Handler,
        makeRequest("GET", `/people?${query.toString()}`, { token: adminToken }),
      );
      assert.equal(page.response.status, 200, JSON.stringify(page.body));
      assertValid(validators.success.listPeople, page.body, `page ${pageNo}`);
      const pageData = (page.body as { data: PersonDto[] }).data;
      allIds.push(...pageData.map((person) => person.id));
      if (!page.body.meta?.hasMore) {
        assert.equal(page.body.meta?.nextCursor, undefined);
        break;
      }
      cursor = page.body.meta?.nextCursor;
    }
    assert.equal(new Set(allIds).size, allIds.length, "pagination has no duplicates");
    assert.equal(allIds.length, 7, "all org people are paginated");
    assert.equal(allIds.includes(otherPerson.id), false);
    assert.ok(allIds.includes(asha.id));
    assert.ok(allIds.includes(ravi.id));
    assert.ok(allIds.includes(users.get("EMPLOYEE")!.id));

    const filtered = await invoke(
      listPeople as Handler,
      makeRequest(
        "GET",
        "/people?q=Asha&role=EMPLOYEE&status=ACTIVE",
        { token: adminToken },
      ),
    );
    assert.equal(filtered.response.status, 200, JSON.stringify(filtered.body));
    assertValid(validators.success.listPeople, filtered.body, "filtered list");
    const filteredData = (filtered.body as { data: PersonDto[] }).data;
    assert.equal(filteredData.length, 1);
    assert.equal(filteredData[0]?.id, asha.id);
    assert.equal(filteredData[0]?.bankLast4, BANK_LAST4);
    assert.equal(filteredData[0]?.idLast4, ID_LAST4);

    const archivedFilter = await invoke(
      listPeople as Handler,
      makeRequest("GET", "/people?status=ARCHIVED", { token: adminToken }),
    );
    assert.equal(archivedFilter.response.status, 200);
    assert.equal((archivedFilter.body as { data: PersonDto[] }).data.length, 0);

    for (const role of ALLOWED_READ_ROLES) {
      const token = tokens.get(role)!;
      const read = await invoke(
        getPerson as Handler,
        makeRequest("GET", `/people/${asha.id}`, { token }),
        { id: asha.id },
      );
      assert.equal(
        read.response.status,
        200,
        `${role} getPerson: ${JSON.stringify(read.body)}`,
      );
      assertValid(validators.success.getPerson, read.body, `${role} getPerson`);
      const person = (read.body as { data: PersonDto }).data;
      assert.equal(person.id, asha.id);
      assert.equal(person.bankLast4, BANK_LAST4);
      assert.equal(person.idLast4, ID_LAST4);
      assertNoFullSensitive(responseText(read), `${role} getPerson`);
    }

    const employeeToken = tokens.get("EMPLOYEE")!;
    const listForbidden = await invoke(
      listPeople as Handler,
      makeRequest("GET", "/people", { token: employeeToken }),
    );
    assert.equal(listForbidden.response.status, 403);
    assertValid(validators.error, listForbidden.body, "employee list forbidden");
    assert.equal(listForbidden.body.error?.code, "FORBIDDEN");
    const getForbidden = await invoke(
      getPerson as Handler,
      makeRequest("GET", `/people/${asha.id}`, { token: employeeToken }),
      { id: asha.id },
    );
    assert.equal(getForbidden.response.status, 403);
    assertValid(validators.error, getForbidden.body, "employee get forbidden");
    assert.equal(getForbidden.body.error?.code, "FORBIDDEN");

    const badQueries = [
      "status=UNKNOWN",
      "role=UNKNOWN",
      "limit=0",
      "limit=201",
      "cursor=not-a-cursor",
    ];
    for (const query of badQueries) {
      const bad = await invoke(
        listPeople as Handler,
        makeRequest("GET", `/people?${query}`, { token: adminToken }),
      );
      assert.equal(bad.response.status, 400, `${query}: ${JSON.stringify(bad.body)}`);
      assertValid(validators.error, bad.body, `bad query ${query}`);
      assert.equal(bad.body.error?.code, "VALIDATION_FAILED");
    }

    const badId = await invoke(
      getPerson as Handler,
      makeRequest("GET", "/people/not-a-uuid", { token: adminToken }),
      { id: "not-a-uuid" },
    );
    assert.equal(badId.response.status, 400);
    assertValid(validators.error, badId.body, "invalid person id");
    assert.equal(badId.body.error?.code, "VALIDATION_FAILED");

    const otherOrgRead = await invoke(
      getPerson as Handler,
      makeRequest("GET", `/people/${otherPerson.id}`, { token: adminToken }),
      { id: otherPerson.id },
    );
    assert.equal(otherOrgRead.response.status, 404);
    assertValid(validators.error, otherOrgRead.body, "other org getPerson");
    assert.equal(otherOrgRead.body.error?.code, "NOT_FOUND");

    const missingRead = await invoke(
      getPerson as Handler,
      makeRequest("GET", `/people/${randomUUID()}`, { token: adminToken }),
      { id: randomUUID() },
    );
    assert.equal(missingRead.response.status, 404);
    assertValid(validators.error, missingRead.body, "missing getPerson");
    assert.equal(missingRead.body.error?.code, "NOT_FOUND");

    const listAudits = await prisma.security_audit_log.findMany({
      where: { org_id: orgId, action: "people.list", result: "ALLOW" },
    });
    assert.ok(listAudits.length >= 5, "list reads are audited");
    const readAudits = await prisma.security_audit_log.findMany({
      where: { org_id: orgId, action: "people.get", result: "ALLOW" },
    });
    assert.ok(readAudits.length >= 4, "get reads are audited");
    for (const audit of [...listAudits, ...readAudits]) {
      assertNoFullSensitive(JSON.stringify(audit.metadata ?? null), "read audit");
    }
  });
});

test("T22 createPerson encrypts bank and ID, validates input, restricts roles and replays idempotently", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const { tokens } = await seedRoleTokens(prisma, orgId);
    const adminToken = tokens.get("ADMIN")!;
    const superToken = tokens.get("SUPER_ADMIN")!;

    const capturedLogs: string[] = [];
    const createdResult = await captureConsole(async () =>
      invoke(
        createPerson as Handler,
        makeRequest("POST", "/people", {
          token: adminToken,
          idempotencyKey: randomUUID(),
          body: {
            ...personBody({ fullName: "  Normalized Person " }),
            email: `Normalized-${randomUUID()}@Example.Test`,
            mobile: "+91 98765 43210",
            bankAccountNumber: "1234 5678 9012",
            bankIfsc: "hdfc0001234",
            idNumber: "2345 6789 0123",
          },
        }),
      ),
    );
    capturedLogs.push(...createdResult.logs);
    const created = createdResult.result;
    assert.equal(created.response.status, 200, JSON.stringify(created.body));
    assertValid(validators.success.createPerson, created.body, "createPerson normalized");
    const person = (created.body as { data: PersonDto }).data;
    assert.equal(person.fullName, "Normalized Person");
    assert.equal(person.mobile, "9876543210");
    assert.equal(person.email?.toLowerCase(), person.email);
    assert.equal(person.role, "EMPLOYEE");
    assert.equal(person.status, "ACTIVE");
    assert.equal(person.joinedOn, "2026-01-15");
    assert.equal(person.bankLast4, BANK_LAST4);
    assert.equal(person.idLast4, ID_LAST4);
    assert.equal(person.version, 1);
    assertNoFullSensitive(responseText(created), "createPerson normalized");
    assert.equal(responseText(created).includes("password"), false);
    assert.equal(responseText(created).includes("token"), false);

    const stored = await prisma.user_account.findUniqueOrThrow({
      where: { id: person.id },
      select: {
        org_id: true,
        full_name: true,
        email: true,
        mobile: true,
        password_hash: true,
        status: true,
        joined_on: true,
        bank_account_name_enc: true,
        bank_account_no_enc: true,
        bank_ifsc_enc: true,
        bank_last4: true,
        id_number_enc: true,
        id_last4: true,
        address: true,
        version: true,
      },
    });
    assert.equal(stored.org_id, orgId);
    assert.equal(stored.password_hash, null);
    assert.equal(stored.mobile, "9876543210");
    assert.equal(stored.bank_last4, BANK_LAST4);
    assert.equal(stored.id_last4, ID_LAST4);
    assert.equal(stored.address, "1 Test Street");
    assert.equal(stored.version, 1);
    assert.ok(stored.bank_account_name_enc);
    assert.ok(stored.bank_account_no_enc);
    assert.ok(stored.bank_ifsc_enc);
    assert.ok(stored.id_number_enc);
    assert.equal(
      Buffer.from(stored.bank_account_no_enc).toString("utf8").includes(BANK_NUMBER),
      false,
    );
    assert.equal(
      Buffer.from(stored.id_number_enc).toString("utf8").includes(ID_NUMBER),
      false,
    );
    assert.equal(
      Buffer.from(stored.bank_account_no_enc).includes(Buffer.from(BANK_NUMBER)),
      false,
    );
    assert.equal(
      Buffer.from(stored.id_number_enc).includes(Buffer.from(ID_NUMBER)),
      false,
    );

    const resetTokens = await prisma.password_reset_token.findMany({
      where: { user_id: person.id },
    });
    assert.equal(resetTokens.length, 1);
    assert.match(resetTokens[0]!.token_hash, /^[0-9a-f]{64}$/);
    assert.equal(resetTokens[0]!.used_at, null);
    assert.ok(resetTokens[0]!.expires_at.getTime() > Date.now());

    const scopeRows = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*)::bigint AS count
      FROM user_scope
      WHERE user_id = ${person.id}::uuid
    `;
    assert.equal(Number(scopeRows[0]?.count ?? 0), 1);

    const createdBySuper = await createPersonOk(superToken, {
      fullName: "Super Created",
      role: "VIEWER",
      email: `super-${randomUUID()}@example.test`,
      mobile: uniqueMobile(),
      joinedOn: "2026-03-01",
      bankAccountName: undefined,
      bankAccountNumber: undefined,
      bankIfsc: undefined,
      idNumber: undefined,
    });
    assert.equal(createdBySuper.role, "VIEWER");
    assert.equal(createdBySuper.bankLast4, undefined);
    assert.equal(createdBySuper.idLast4, undefined);

    const countBeforeForbidden = await prisma.user_account.count({
      where: { org_id: orgId },
    });
    for (const role of FORBIDDEN_WRITE_ROLES) {
      const forbidden = await invoke(
        createPerson as Handler,
        makeRequest("POST", "/people", {
          token: tokens.get(role)!,
          idempotencyKey: randomUUID(),
          body: personBody({ fullName: `Forbidden ${role}` }),
        }),
      );
      assert.equal(
        forbidden.response.status,
        403,
        `${role} createPerson: ${JSON.stringify(forbidden.body)}`,
      );
      assertValid(validators.error, forbidden.body, `${role} create forbidden`);
      assert.equal(forbidden.body.error?.code, "FORBIDDEN");
    }
    assert.equal(
      await prisma.user_account.count({ where: { org_id: orgId } }),
      countBeforeForbidden,
      "forbidden role creates no person",
    );

    const invalidBodies: Array<{ label: string; body: Record<string, unknown> }> = [
      { label: "missing fullName", body: personBodyWithout("fullName") },
      { label: "missing role", body: personBodyWithout("role") },
      { label: "missing joinedOn", body: personBodyWithout("joinedOn") },
      { label: "invalid role", body: personBody({ role: "OWNER" }) },
      { label: "invalid date", body: personBody({ joinedOn: "2026-02-30" }) },
      { label: "invalid email", body: personBody({ email: "bad-email" }) },
      { label: "invalid mobile", body: personBody({ mobile: "12345" }) },
      { label: "invalid idNumber", body: personBody({ idNumber: "1234" }) },
      { label: "invalid ifsc", body: personBody({ bankIfsc: "BAD" }) },
      {
        label: "invalid bank number",
        body: personBody({ bankAccountNumber: "12" }),
      },
      {
        label: "missing email and mobile",
        body: personBodyWithout("email", "mobile"),
      },
    ];
    for (const { label, body } of invalidBodies) {
      const before = await prisma.user_account.count({ where: { org_id: orgId } });
      const invalid = await invoke(
        createPerson as Handler,
        makeRequest("POST", "/people", {
          token: adminToken,
          idempotencyKey: randomUUID(),
          body,
        }),
      );
      assert.equal(invalid.response.status, 400, `${label}: ${JSON.stringify(invalid.body)}`);
      assertValid(validators.error, invalid.body, label);
      assert.equal(invalid.body.error?.code, "VALIDATION_FAILED", label);
      assert.equal(
        await prisma.user_account.count({ where: { org_id: orgId } }),
        before,
        `${label} stores no person`,
      );
    }

    const missingKey = await invoke(
      createPerson as Handler,
      makeRequest("POST", "/people", {
        token: adminToken,
        body: personBody(),
      }),
    );
    assert.equal(missingKey.response.status, 400);
    assertValid(validators.error, missingKey.body, "missing idempotency key");
    assert.equal(missingKey.body.error?.code, "VALIDATION_FAILED");

    const badKey = await invoke(
      createPerson as Handler,
      makeRequest("POST", "/people", {
        token: adminToken,
        idempotencyKey: "not-a-uuid",
        body: personBody(),
      }),
    );
    assert.equal(badKey.response.status, 400);
    assertValid(validators.error, badKey.body, "invalid idempotency key");
    assert.equal(badKey.body.error?.code, "VALIDATION_FAILED");

    const duplicateEmail = await invoke(
      createPerson as Handler,
      makeRequest("POST", "/people", {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: personBody({
          email: person.email!.toUpperCase(),
          mobile: uniqueMobile(),
        }),
      }),
    );
    assert.equal(duplicateEmail.response.status, 409, JSON.stringify(duplicateEmail.body));
    assertValid(validators.error, duplicateEmail.body, "duplicate email");
    assert.equal(duplicateEmail.body.error?.code, "DUPLICATE");

    const duplicateMobile = await invoke(
      createPerson as Handler,
      makeRequest("POST", "/people", {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: personBody({
          email: `dup-${randomUUID()}@example.test`,
          mobile: person.mobile!,
        }),
      }),
    );
    assert.equal(duplicateMobile.response.status, 409);
    assertValid(validators.error, duplicateMobile.body, "duplicate mobile");
    assert.equal(duplicateMobile.body.error?.code, "DUPLICATE");

    const replayKey = randomUUID();
    const replayBody = personBody({ fullName: "Replay Person" });
    const first = await invoke(
      createPerson as Handler,
      makeRequest("POST", "/people", {
        token: adminToken,
        idempotencyKey: replayKey,
        body: replayBody,
      }),
    );
    assert.equal(first.response.status, 200, JSON.stringify(first.body));
    assertValid(validators.success.createPerson, first.body, "replay first");
    const firstPerson = (first.body as { data: PersonDto }).data;
    const replay = await invoke(
      createPerson as Handler,
      makeRequest("POST", "/people", {
        token: adminToken,
        idempotencyKey: replayKey,
        body: replayBody,
      }),
    );
    assert.equal(replay.response.status, 200, JSON.stringify(replay.body));
    assertValid(validators.success.createPerson, replay.body, "create replay");
    assert.deepEqual(replay.body, first.body);
    assert.equal(
      await prisma.user_account.count({
        where: { org_id: orgId, email: replayBody.email as string },
      }),
      1,
    );
    assert.equal(
      await prisma.security_audit_log.count({
        where: {
          org_id: orgId,
          action: "people.create",
          entity_id: firstPerson.id,
          result: "ALLOW",
        },
      }),
      1,
    );

    const conflict = await invoke(
      createPerson as Handler,
      makeRequest("POST", "/people", {
        token: adminToken,
        idempotencyKey: replayKey,
        body: personBody({ fullName: "Different Body" }),
      }),
    );
    assert.equal(conflict.response.status, 409, JSON.stringify(conflict.body));
    assertValid(validators.error, conflict.body, "idempotency conflict");
    assert.equal(conflict.body.error?.code, "IDEMPOTENCY_CONFLICT");

    const audits = await prisma.security_audit_log.findMany({
      where: { org_id: orgId, action: "people.create" },
    });
    assert.ok(audits.length >= 3);
    for (const audit of audits) {
      assertNoFullSensitive(JSON.stringify(audit.metadata ?? null), "create audit");
    }
    for (const log of capturedLogs) {
      assertNoFullSensitive(log, "captured console log");
    }
  });
});

test("T22 updatePerson requires step-up, validates version and input, restricts roles and replays idempotently", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const { users, tokens } = await seedRoleTokens(prisma, orgId);
    const adminToken = tokens.get("ADMIN")!;
    const superToken = tokens.get("SUPER_ADMIN")!;
    await enrollPin(adminToken);
    await enrollPin(superToken);
    const person = await createPersonOk(adminToken, { fullName: "Update Target" });

    const updatedEmail = `updated-${randomUUID()}@example.test`;
    const updateKey = randomUUID();
    const grant = await issuePinGrant(adminToken, "updatePerson", person.id);
    const updateBody = {
      fullName: "Updated Person",
      role: "SUPERVISOR",
      email: updatedEmail,
      mobile: uniqueMobile(),
      version: 1,
    };
    const updated = await invoke(
      updatePerson as Handler,
      makeRequest("PATCH", `/people/${person.id}`, {
        token: adminToken,
        idempotencyKey: updateKey,
        stepUpGrant: grant,
        body: updateBody,
      }),
      { id: person.id },
    );
    assert.equal(updated.response.status, 200, JSON.stringify(updated.body));
    assertValid(validators.success.updatePerson, updated.body, "updatePerson");
    const updatedPerson = (updated.body as { data: PersonDto }).data;
    assert.equal(updatedPerson.fullName, "Updated Person");
    assert.equal(updatedPerson.role, "SUPERVISOR");
    assert.equal(updatedPerson.email, updatedEmail);
    assert.equal(updatedPerson.version, 2);
    assert.equal(updatedPerson.bankLast4, BANK_LAST4);
    assert.equal(updatedPerson.idLast4, ID_LAST4);
    assertNoFullSensitive(responseText(updated), "updatePerson response");

    const replay = await invoke(
      updatePerson as Handler,
      makeRequest("PATCH", `/people/${person.id}`, {
        token: adminToken,
        idempotencyKey: updateKey,
        stepUpGrant: grant,
        body: updateBody,
      }),
      { id: person.id },
    );
    assert.equal(replay.response.status, 200, JSON.stringify(replay.body));
    assertValid(validators.success.updatePerson, replay.body, "update replay");
    assert.deepEqual(replay.body, updated.body);
    assert.equal(
      await prisma.security_audit_log.count({
        where: {
          org_id: orgId,
          action: "people.update",
          entity_id: person.id,
          result: "ALLOW",
        },
      }),
      1,
    );

    const conflict = await invoke(
      updatePerson as Handler,
      makeRequest("PATCH", `/people/${person.id}`, {
        token: adminToken,
        idempotencyKey: updateKey,
        stepUpGrant: grant,
        body: { ...updateBody, fullName: "Conflict Name" },
      }),
      { id: person.id },
    );
    assert.equal(conflict.response.status, 409, JSON.stringify(conflict.body));
    assertValid(validators.error, conflict.body, "update replay conflict");
    assert.equal(conflict.body.error?.code, "IDEMPOTENCY_CONFLICT");

    const reusedGrant = await invoke(
      updatePerson as Handler,
      makeRequest("PATCH", `/people/${person.id}`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        stepUpGrant: grant,
        body: { fullName: "Reuse Grant", version: 2 },
      }),
      { id: person.id },
    );
    assert.equal(reusedGrant.response.status, 412, JSON.stringify(reusedGrant.body));
    assertValid(validators.error, reusedGrant.body, "reused grant");
    assert.equal(reusedGrant.body.error?.code, "STEP_UP_INVALID");

    const superGrant = await issuePinGrant(superToken, "updatePerson", person.id);
    const superUpdated = await invoke(
      updatePerson as Handler,
      makeRequest("PATCH", `/people/${person.id}`, {
        token: superToken,
        idempotencyKey: randomUUID(),
        stepUpGrant: superGrant,
        body: { fullName: "Super Updated", version: 2 },
      }),
      { id: person.id },
    );
    assert.equal(superUpdated.response.status, 200, JSON.stringify(superUpdated.body));
    assertValid(validators.success.updatePerson, superUpdated.body, "super update");
    assert.equal((superUpdated.body as { data: PersonDto }).data.version, 3);
    assert.equal((superUpdated.body as { data: PersonDto }).data.fullName, "Super Updated");

    for (const role of FORBIDDEN_WRITE_ROLES) {
      const forbidden = await invoke(
        updatePerson as Handler,
        makeRequest("PATCH", `/people/${person.id}`, {
          token: tokens.get(role)!,
          idempotencyKey: randomUUID(),
          body: { fullName: `Forbidden ${role}`, version: 3 },
        }),
        { id: person.id },
      );
      assert.equal(forbidden.response.status, 403, `${role}: ${JSON.stringify(forbidden.body)}`);
      assertValid(validators.error, forbidden.body, `${role} update forbidden`);
      assert.equal(forbidden.body.error?.code, "FORBIDDEN");
    }
    const unchanged = await prisma.user_account.findUniqueOrThrow({
      where: { id: person.id },
    });
    assert.equal(unchanged.full_name, "Super Updated");
    assert.equal(unchanged.version, 3);

    const invalidBodies: Array<{ label: string; body: Record<string, unknown> }> = [
      { label: "missing version", body: { fullName: "No Version" } },
      { label: "zero version", body: { fullName: "Zero", version: 0 } },
      { label: "string version", body: { fullName: "String", version: "3" } },
      { label: "invalid role", body: { role: "OWNER", version: 3 } },
      { label: "invalid email", body: { email: "bad", version: 3 } },
      { label: "invalid mobile", body: { mobile: "123", version: 3 } },
      { label: "empty update", body: { version: 3 } },
    ];
    for (const { label, body } of invalidBodies) {
      const invalid = await invoke(
        updatePerson as Handler,
        makeRequest("PATCH", `/people/${person.id}`, {
          token: adminToken,
          idempotencyKey: randomUUID(),
          body,
        }),
        { id: person.id },
      );
      assert.equal(invalid.response.status, 400, `${label}: ${JSON.stringify(invalid.body)}`);
      assertValid(validators.error, invalid.body, `update invalid ${label}`);
      assert.equal(invalid.body.error?.code, "VALIDATION_FAILED", label);
    }

    const badId = await invoke(
      updatePerson as Handler,
      makeRequest("PATCH", "/people/not-a-uuid", {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: { fullName: "Bad Id", version: 3 },
      }),
      { id: "not-a-uuid" },
    );
    assert.equal(badId.response.status, 400);
    assertValid(validators.error, badId.body, "update invalid id");
    assert.equal(badId.body.error?.code, "VALIDATION_FAILED");

    const staleGrant = await issuePinGrant(adminToken, "updatePerson", person.id);
    const stale = await invoke(
      updatePerson as Handler,
      makeRequest("PATCH", `/people/${person.id}`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        stepUpGrant: staleGrant,
        body: { fullName: "Stale Update", version: 1 },
      }),
      { id: person.id },
    );
    assert.equal(stale.response.status, 412, JSON.stringify(stale.body));
    assertValid(validators.error, stale.body, "stale update version");
    assert.equal(stale.body.error?.code, "VERSION_CONFLICT");
    assert.equal(stale.body.error?.details?.currentVersion, 3);

    const missingGrant = await invoke(
      updatePerson as Handler,
      makeRequest("PATCH", `/people/${person.id}`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: { fullName: "No Grant", version: 3 },
      }),
      { id: person.id },
    );
    assert.equal(missingGrant.response.status, 412, JSON.stringify(missingGrant.body));
    assertValid(validators.error, missingGrant.body, "missing update grant");
    assert.equal(missingGrant.body.error?.code, "STEP_UP_REQUIRED");

    const invalidGrant = await invoke(
      updatePerson as Handler,
      makeRequest("PATCH", `/people/${person.id}`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        stepUpGrant: "unknown-grant",
        body: { fullName: "Bad Grant", version: 3 },
      }),
      { id: person.id },
    );
    assert.equal(invalidGrant.response.status, 412, JSON.stringify(invalidGrant.body));
    assertValid(validators.error, invalidGrant.body, "invalid update grant");
    assert.equal(invalidGrant.body.error?.code, "STEP_UP_INVALID");

    const wrongActionGrant = await issuePinGrant(adminToken, "archivePerson", person.id);
    const wrongAction = await invoke(
      updatePerson as Handler,
      makeRequest("PATCH", `/people/${person.id}`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        stepUpGrant: wrongActionGrant,
        body: { fullName: "Wrong Action", version: 3 },
      }),
      { id: person.id },
    );
    assert.equal(wrongAction.response.status, 412, JSON.stringify(wrongAction.body));
    assertValid(validators.error, wrongAction.body, "wrong action grant");
    assert.equal(wrongAction.body.error?.code, "STEP_UP_INVALID");

    const wrongResourceGrant = await issuePinGrant(
      adminToken,
      "updatePerson",
      randomUUID(),
    );
    const wrongResource = await invoke(
      updatePerson as Handler,
      makeRequest("PATCH", `/people/${person.id}`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        stepUpGrant: wrongResourceGrant,
        body: { fullName: "Wrong Resource", version: 3 },
      }),
      { id: person.id },
    );
    assert.equal(wrongResource.response.status, 412, JSON.stringify(wrongResource.body));
    assertValid(validators.error, wrongResource.body, "wrong resource grant");
    assert.equal(wrongResource.body.error?.code, "STEP_UP_INVALID");

    const other = await createPersonOk(adminToken, { fullName: "Other Update Person" });
    const duplicateGrant = await issuePinGrant(adminToken, "updatePerson", other.id);
    const duplicate = await invoke(
      updatePerson as Handler,
      makeRequest("PATCH", `/people/${other.id}`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        stepUpGrant: duplicateGrant,
        body: { email: updatedEmail, version: 1 },
      }),
      { id: other.id },
    );
    assert.equal(duplicate.response.status, 409, JSON.stringify(duplicate.body));
    assertValid(validators.error, duplicate.body, "update duplicate email");
    assert.equal(duplicate.body.error?.code, "DUPLICATE");
    const otherRow = await prisma.user_account.findUniqueOrThrow({
      where: { id: other.id },
    });
    assert.notEqual(otherRow.email, updatedEmail);

    const audits = await prisma.security_audit_log.findMany({
      where: { org_id: orgId, action: { in: ["people.update", "stepUp.grant.consume"] } },
    });
    for (const audit of audits) {
      assertNoFullSensitive(JSON.stringify(audit.metadata ?? null), "update audit");
    }
    assert.ok(
      users.get("ADMIN"),
      "role seed present",
    );
  });
});

test("T22 deleteTestPerson deletes zero-history accounts with step-up, restricts roles, validates and replays idempotently", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const { tokens } = await seedRoleTokens(prisma, orgId);
    const adminToken = tokens.get("ADMIN")!;
    const superToken = tokens.get("SUPER_ADMIN")!;
    await enrollPin(adminToken);
    await enrollPin(superToken);
    const target = await createPersonOk(adminToken, { fullName: "Delete Target" });
    const archiveTarget = await createPersonOk(adminToken, { fullName: "Archive For Delete" });

    for (const role of FORBIDDEN_WRITE_ROLES) {
      const forbidden = await invoke(
        deleteTestPerson as Handler,
        makeRequest("DELETE", `/people/${target.id}`, {
          token: tokens.get(role)!,
          idempotencyKey: randomUUID(),
        }),
        { id: target.id },
      );
      assert.equal(forbidden.response.status, 403, `${role}: ${JSON.stringify(forbidden.body)}`);
      assertValid(validators.error, forbidden.body, `${role} delete forbidden`);
      assert.equal(forbidden.body.error?.code, "FORBIDDEN");
    }
    assert.ok(await prisma.user_account.findUnique({ where: { id: target.id } }));

    const invalidId = await invoke(
      deleteTestPerson as Handler,
      makeRequest("DELETE", "/people/not-a-uuid", {
        token: adminToken,
        idempotencyKey: randomUUID(),
      }),
      { id: "not-a-uuid" },
    );
    assert.equal(invalidId.response.status, 400, JSON.stringify(invalidId.body));
    assertValid(validators.error, invalidId.body, "delete invalid id");
    assert.equal(invalidId.body.error?.code, "VALIDATION_FAILED");

    const missingKey = await invoke(
      deleteTestPerson as Handler,
      makeRequest("DELETE", `/people/${target.id}`, { token: adminToken }),
      { id: target.id },
    );
    assert.equal(missingKey.response.status, 400);
    assertValid(validators.error, missingKey.body, "delete missing idempotency key");
    assert.equal(missingKey.body.error?.code, "VALIDATION_FAILED");

    const missingGrant = await invoke(
      deleteTestPerson as Handler,
      makeRequest("DELETE", `/people/${target.id}`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
      }),
      { id: target.id },
    );
    assert.equal(missingGrant.response.status, 412, JSON.stringify(missingGrant.body));
    assertValid(validators.error, missingGrant.body, "delete missing grant");
    assert.equal(missingGrant.body.error?.code, "STEP_UP_REQUIRED");

    const invalidGrant = await invoke(
      deleteTestPerson as Handler,
      makeRequest("DELETE", `/people/${target.id}`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        stepUpGrant: "unknown-grant",
      }),
      { id: target.id },
    );
    assert.equal(invalidGrant.response.status, 412, JSON.stringify(invalidGrant.body));
    assertValid(validators.error, invalidGrant.body, "delete invalid grant");
    assert.equal(invalidGrant.body.error?.code, "STEP_UP_INVALID");

    const wrongActionGrant = await issuePinGrant(adminToken, "archivePerson", target.id);
    const wrongAction = await invoke(
      deleteTestPerson as Handler,
      makeRequest("DELETE", `/people/${target.id}`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        stepUpGrant: wrongActionGrant,
      }),
      { id: target.id },
    );
    assert.equal(wrongAction.response.status, 412, JSON.stringify(wrongAction.body));
    assertValid(validators.error, wrongAction.body, "delete wrong action grant");
    assert.equal(wrongAction.body.error?.code, "STEP_UP_INVALID");

    const grant = await issuePinGrant(adminToken, "deleteTestPerson", target.id);
    const deleteKey = randomUUID();
    const deleted = await invoke(
      deleteTestPerson as Handler,
      makeRequest("DELETE", `/people/${target.id}`, {
        token: adminToken,
        idempotencyKey: deleteKey,
        stepUpGrant: grant,
      }),
      { id: target.id },
    );
    assert.equal(deleted.response.status, 200, JSON.stringify(deleted.body));
    assertValid(validators.success.deleteTestPerson, deleted.body, "deleteTestPerson");
    assert.deepEqual(deleted.body.data, { ok: true });
    assert.equal(await prisma.user_account.count({ where: { id: target.id } }), 0);
    assert.equal(
      await prisma.password_reset_token.count({ where: { user_id: target.id } }),
      0,
    );
    const scopeRows = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*)::bigint AS count
      FROM user_scope
      WHERE user_id = ${target.id}::uuid
    `;
    assert.equal(Number(scopeRows[0]?.count ?? 0), 0);

    const replay = await invoke(
      deleteTestPerson as Handler,
      makeRequest("DELETE", `/people/${target.id}`, {
        token: adminToken,
        idempotencyKey: deleteKey,
        stepUpGrant: grant,
      }),
      { id: target.id },
    );
    assert.equal(replay.response.status, 200, JSON.stringify(replay.body));
    assertValid(validators.success.deleteTestPerson, replay.body, "delete replay");
    assert.deepEqual(replay.body, deleted.body);
    assert.equal(
      await prisma.security_audit_log.count({
        where: {
          org_id: orgId,
          action: "people.delete",
          entity_id: target.id,
          result: "ALLOW",
        },
      }),
      1,
    );

    const superGrant = await issuePinGrant(
      superToken,
      "deleteTestPerson",
      archiveTarget.id,
    );
    const superDeleted = await invoke(
      deleteTestPerson as Handler,
      makeRequest("DELETE", `/people/${archiveTarget.id}`, {
        token: superToken,
        idempotencyKey: randomUUID(),
        stepUpGrant: superGrant,
      }),
      { id: archiveTarget.id },
    );
    assert.equal(superDeleted.response.status, 200, JSON.stringify(superDeleted.body));
    assertValid(validators.success.deleteTestPerson, superDeleted.body, "super delete");
    assert.equal(
      await prisma.user_account.count({ where: { id: archiveTarget.id } }),
      0,
    );

    const audits = await prisma.security_audit_log.findMany({
      where: { org_id: orgId, action: "people.delete" },
    });
    for (const audit of audits) {
      assertNoFullSensitive(JSON.stringify(audit.metadata ?? null), "delete audit");
    }
  });
});

test("T22 archivePerson preserves history, revokes sessions, requires step-up, restricts roles and replays idempotently", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const { tokens } = await seedRoleTokens(prisma, orgId);
    const adminToken = tokens.get("ADMIN")!;
    const superToken = tokens.get("SUPER_ADMIN")!;
    await enrollPin(adminToken);
    await enrollPin(superToken);
    const admin = await prisma.user_account.findFirstOrThrow({
      where: { org_id: orgId, role: "ADMIN" },
    });
    const target = await createPersonOk(adminToken, { fullName: "Archive Target" });
    const target2 = await createPersonOk(adminToken, { fullName: "Archive Target 2" });

    await prisma.user_account.update({
      where: { id: target.id },
      data: { password_hash: await bcrypt.hash("Password123!", 4) },
    });
    const targetToken = await loginUser({
      id: target.id,
      email: target.email!,
      password: "Password123!",
    });
    const meBefore = await invoke(
      getMe as Handler,
      makeRequest("GET", "/me", { token: targetToken }),
    );
    assert.equal(meBefore.response.status, 200, JSON.stringify(meBefore.body));

    await prisma.advance.create({
      data: {
        org_id: orgId,
        employee_id: target.id,
        amount_paise: BigInt(2000),
        given_on: new Date("2026-01-21T00:00:00.000Z"),
        created_by: admin.id,
      },
    });

    for (const role of FORBIDDEN_WRITE_ROLES) {
      const forbidden = await invoke(
        archivePerson as Handler,
        makeRequest("POST", `/people/${target.id}/archive`, {
          token: tokens.get(role)!,
          idempotencyKey: randomUUID(),
          body: { reason: `Forbidden ${role}`, version: 1 },
        }),
        { id: target.id },
      );
      assert.equal(forbidden.response.status, 403, `${role}: ${JSON.stringify(forbidden.body)}`);
      assertValid(validators.error, forbidden.body, `${role} archive forbidden`);
      assert.equal(forbidden.body.error?.code, "FORBIDDEN");
    }
    const targetStillActive = await prisma.user_account.findUniqueOrThrow({
      where: { id: target.id },
    });
    assert.equal(targetStillActive.status, "ACTIVE");

    const invalidPath = await invoke(
      archivePerson as Handler,
      makeRequest("POST", "/people/not-a-uuid/archive", {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: { reason: "Bad path", version: 1 },
      }),
      { id: "not-a-uuid" },
    );
    assert.equal(invalidPath.response.status, 400, JSON.stringify(invalidPath.body));
    assertValid(validators.error, invalidPath.body, "archive invalid path");
    assert.equal(invalidPath.body.error?.code, "VALIDATION_FAILED");

    const invalidBodies: Array<{ label: string; body: Record<string, unknown> }> = [
      { label: "missing reason", body: { version: 1 } },
      { label: "blank reason", body: { reason: "   ", version: 1 } },
      { label: "missing version", body: { reason: "No version" } },
      { label: "zero version", body: { reason: "Zero", version: 0 } },
    ];
    for (const { label, body } of invalidBodies) {
      const invalid = await invoke(
        archivePerson as Handler,
        makeRequest("POST", `/people/${target.id}/archive`, {
          token: adminToken,
          idempotencyKey: randomUUID(),
          body,
        }),
        { id: target.id },
      );
      assert.equal(invalid.response.status, 400, `${label}: ${JSON.stringify(invalid.body)}`);
      assertValid(validators.error, invalid.body, `archive invalid ${label}`);
      assert.equal(invalid.body.error?.code, "VALIDATION_FAILED", label);
    }

    const missingKey = await invoke(
      archivePerson as Handler,
      makeRequest("POST", `/people/${target.id}/archive`, {
        token: adminToken,
        body: { reason: "No key", version: 1 },
      }),
      { id: target.id },
    );
    assert.equal(missingKey.response.status, 400);
    assertValid(validators.error, missingKey.body, "archive missing key");
    assert.equal(missingKey.body.error?.code, "VALIDATION_FAILED");

    const missingGrant = await invoke(
      archivePerson as Handler,
      makeRequest("POST", `/people/${target.id}/archive`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: { reason: "No grant", version: 1 },
      }),
      { id: target.id },
    );
    assert.equal(missingGrant.response.status, 412, JSON.stringify(missingGrant.body));
    assertValid(validators.error, missingGrant.body, "archive missing grant");
    assert.equal(missingGrant.body.error?.code, "STEP_UP_REQUIRED");

    const invalidGrant = await invoke(
      archivePerson as Handler,
      makeRequest("POST", `/people/${target.id}/archive`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        stepUpGrant: "unknown-grant",
        body: { reason: "Bad grant", version: 1 },
      }),
      { id: target.id },
    );
    assert.equal(invalidGrant.response.status, 412, JSON.stringify(invalidGrant.body));
    assertValid(validators.error, invalidGrant.body, "archive invalid grant");
    assert.equal(invalidGrant.body.error?.code, "STEP_UP_INVALID");

    const wrongActionGrant = await issuePinGrant(adminToken, "updatePerson", target.id);
    const wrongAction = await invoke(
      archivePerson as Handler,
      makeRequest("POST", `/people/${target.id}/archive`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        stepUpGrant: wrongActionGrant,
        body: { reason: "Wrong action", version: 1 },
      }),
      { id: target.id },
    );
    assert.equal(wrongAction.response.status, 412, JSON.stringify(wrongAction.body));
    assertValid(validators.error, wrongAction.body, "archive wrong action grant");
    assert.equal(wrongAction.body.error?.code, "STEP_UP_INVALID");

    const grant = await issuePinGrant(adminToken, "archivePerson", target.id);
    const archiveKey = randomUUID();
    const archiveBody = { reason: "Left company", version: 1 };
    const archived = await invoke(
      archivePerson as Handler,
      makeRequest("POST", `/people/${target.id}/archive`, {
        token: adminToken,
        idempotencyKey: archiveKey,
        stepUpGrant: grant,
        body: archiveBody,
      }),
      { id: target.id },
    );
    assert.equal(archived.response.status, 200, JSON.stringify(archived.body));
    assertValid(validators.success.archivePerson, archived.body, "archivePerson");
    const archivedPerson = (archived.body as { data: PersonDto }).data;
    assert.equal(archivedPerson.status, "ARCHIVED");
    assert.equal(archivedPerson.version, 2);
    assert.equal(archivedPerson.bankLast4, BANK_LAST4);
    assert.equal(archivedPerson.idLast4, ID_LAST4);
    assertNoFullSensitive(responseText(archived), "archivePerson response");

    const sessions = await prisma.device_session.findMany({
      where: { user_id: target.id },
    });
    assert.ok(sessions.length > 0, "target had a session before archive");
    assert.equal(
      sessions.every((session) => session.revoked_at !== null),
      true,
      "archive revokes sessions",
    );
    const history = await prisma.advance.findMany({
      where: { employee_id: target.id },
    });
    assert.equal(history.length, 1, "archive preserves history");

    const oldTokenRead = await invoke(
      getMe as Handler,
      makeRequest("GET", "/me", { token: targetToken }),
    );
    assert.equal(oldTokenRead.response.status, 401);
    assertValid(validators.error, oldTokenRead.body, "archived old token");
    const relogin = await invoke(
      login as Handler,
      makeRequest("POST", "/auth/login", {
        body: {
          identifier: target.email!,
          password: "Password123!",
          deviceId: `device-${target.id}-again`,
          sharedDevice: false,
        },
      }),
    );
    assert.equal(relogin.response.status, 401, JSON.stringify(relogin.body));
    assertValid(validators.error, relogin.body, "archived login");

    const replay = await invoke(
      archivePerson as Handler,
      makeRequest("POST", `/people/${target.id}/archive`, {
        token: adminToken,
        idempotencyKey: archiveKey,
        stepUpGrant: grant,
        body: archiveBody,
      }),
      { id: target.id },
    );
    assert.equal(replay.response.status, 200, JSON.stringify(replay.body));
    assertValid(validators.success.archivePerson, replay.body, "archive replay");
    assert.deepEqual(replay.body, archived.body);
    assert.equal(
      await prisma.security_audit_log.count({
        where: {
          org_id: orgId,
          action: "people.archive",
          entity_id: target.id,
          result: "ALLOW",
        },
      }),
      1,
    );

    const deleteAfterArchiveGrant = await issuePinGrant(
      adminToken,
      "deleteTestPerson",
      target.id,
    );
    const deleteAfterArchive = await invoke(
      deleteTestPerson as Handler,
      makeRequest("DELETE", `/people/${target.id}`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        stepUpGrant: deleteAfterArchiveGrant,
      }),
      { id: target.id },
    );
    assert.equal(
      deleteAfterArchive.response.status,
      409,
      JSON.stringify(deleteAfterArchive.body),
    );
    assertValid(validators.error, deleteAfterArchive.body, "archive-first delete");
    assert.equal(deleteAfterArchive.body.error?.code, "HAS_HISTORY");
    const archivedRow = await prisma.user_account.findUniqueOrThrow({
      where: { id: target.id },
    });
    assert.equal(archivedRow.status, "ARCHIVED");

    const conflictGrant = await issuePinGrant(adminToken, "archivePerson", target2.id);
    const conflict = await invoke(
      archivePerson as Handler,
      makeRequest("POST", `/people/${target2.id}/archive`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        stepUpGrant: conflictGrant,
        body: { reason: "Stale version", version: 2 },
      }),
      { id: target2.id },
    );
    assert.equal(conflict.response.status, 412, JSON.stringify(conflict.body));
    assertValid(validators.error, conflict.body, "archive version conflict");
    assert.equal(conflict.body.error?.code, "VERSION_CONFLICT");
    assert.equal(conflict.body.error?.details?.currentVersion, 1);

    const superGrant = await issuePinGrant(superToken, "archivePerson", target2.id);
    const superArchived = await invoke(
      archivePerson as Handler,
      makeRequest("POST", `/people/${target2.id}/archive`, {
        token: superToken,
        idempotencyKey: randomUUID(),
        stepUpGrant: superGrant,
        body: { reason: "Super archive", version: 1 },
      }),
      { id: target2.id },
    );
    assert.equal(superArchived.response.status, 200, JSON.stringify(superArchived.body));
    assertValid(validators.success.archivePerson, superArchived.body, "super archive");
    assert.equal((superArchived.body as { data: PersonDto }).data.status, "ARCHIVED");
    assert.equal((superArchived.body as { data: PersonDto }).data.version, 2);

    const audits = await prisma.security_audit_log.findMany({
      where: { org_id: orgId, action: "people.archive" },
    });
    for (const audit of audits) {
      assertNoFullSensitive(JSON.stringify(audit.metadata ?? null), "archive audit");
      assert.equal(JSON.stringify(audit.metadata ?? null).includes("password"), false);
    }
  });
});
