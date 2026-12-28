import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test, { after } from "node:test";

import bcrypt from "bcryptjs";

import {
  GET as listClients,
  POST as createClient,
} from "../src/app/api/mobile/v1/clients/route";
import { PATCH as updateClient } from "../src/app/api/mobile/v1/clients/[id]/route";
import {
  GET as listProjects,
  POST as createProject,
} from "../src/app/api/mobile/v1/projects/route";
import { PATCH as updateProject } from "../src/app/api/mobile/v1/projects/[id]/route";
import {
  GET as listJobRoles,
  POST as createJobRole,
} from "../src/app/api/mobile/v1/roles/route";
import { PATCH as updateJobRole } from "../src/app/api/mobile/v1/roles/[id]/route";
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

process.env.AUTH_SECRET ??= "t20-test-secret-0123456789abcdef";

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
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T20 tests",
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
  const name = `erp_t20_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
      data: { id: orgId, name: `T20 Organization ${orgId}` },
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
  const email = `t20-${id}@example.test`;
  await prisma.user_account.create({
    data: {
      id,
      org_id: orgId,
      role,
      full_name: `T20 ${role}`,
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
      listClients: success("/clients", "get"),
      createClient: success("/clients", "post"),
      updateClient: success("/clients/{id}", "patch"),
      listProjects: success("/projects", "get"),
      createProject: success("/projects", "post"),
      updateProject: success("/projects/{id}", "patch"),
      listJobRoles: success("/roles", "get"),
      createJobRole: success("/roles", "post"),
      updateJobRole: success("/roles/{id}", "patch"),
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
    "x-forwarded-for": "203.0.113.71",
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

function clientBody(overrides: Record<string, unknown> = {}) {
  return {
    name: `Client ${randomUUID()}`,
    addressLine: "12 Main Street",
    city: "Pune",
    state: "Maharashtra",
    stateCode: "MH",
    pinCode: "411001",
    country: "IN",
    contactName: "Asha Patil",
    contactMobile: "9999999999",
    gstin: "27ABCDE1234F1Z5",
    ...overrides,
  };
}

function projectBody(overrides: Record<string, unknown> = {}) {
  return {
    kind: "INTERNAL",
    name: `Project ${randomUUID()}`,
    status: "ACTIVE",
    startDate: "2026-01-01",
    endDate: "2026-12-31",
    siteAddress: "Plot 5, Industrial Area",
    siteCity: "Pune",
    siteState: "Maharashtra",
    siteStateCode: "MH",
    sitePinCode: "411001",
    ...overrides,
  };
}

function roleBody(overrides: Record<string, unknown> = {}) {
  return {
    code: `ROLE_${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`,
    name: "Helper",
    billRatePaise: 50000,
    costRatePaise: 40000,
    nightAllowancePaise: 5000,
    otherAllowancePaise: 1000,
    active: true,
    ...overrides,
  };
}

type ClientDto = {
  id: string;
  name: string;
  addressLine: string;
  city: string;
  state: string;
  stateCode: string;
  pinCode: string;
  country: string;
  gstin?: string;
  contactName?: string;
  contactMobile?: string;
  status: "ACTIVE" | "ARCHIVED";
  version: number;
};

type ProjectDto = {
  id: string;
  kind: "CLIENT" | "INTERNAL";
  clientId?: string;
  name: string;
  status: string;
  startDate: string;
  endDate?: string;
  siteAddress?: string;
  siteCity?: string;
  siteState?: string;
  siteStateCode?: string;
  sitePinCode?: string;
  version: number;
};

type JobRoleDto = {
  id: string;
  code: string;
  name: string;
  billRatePaise: number;
  costRatePaise: number;
  nightAllowancePaise: number;
  otherAllowancePaise: number;
  active: boolean;
  version: number;
};

async function createClientAs(
  token: string,
  overrides: Record<string, unknown> = {},
): Promise<ClientDto> {
  const created = await invoke(
    createClient as Handler,
    makeRequest("POST", "/clients", {
      token,
      idempotencyKey: randomUUID(),
      body: clientBody(overrides),
    }),
  );
  assert.equal(created.response.status, 200, JSON.stringify(created.body));
  assertValid(validators.success.createClient, created.body, "createClient");
  return (created.body as { data: ClientDto }).data;
}

async function createProjectAs(
  token: string,
  overrides: Record<string, unknown> = {},
): Promise<ProjectDto> {
  const created = await invoke(
    createProject as Handler,
    makeRequest("POST", "/projects", {
      token,
      idempotencyKey: randomUUID(),
      body: projectBody(overrides),
    }),
  );
  assert.equal(created.response.status, 200, JSON.stringify(created.body));
  assertValid(validators.success.createProject, created.body, "createProject");
  return (created.body as { data: ProjectDto }).data;
}

async function createRoleAs(
  token: string,
  overrides: Record<string, unknown> = {},
): Promise<JobRoleDto> {
  const created = await invoke(
    createJobRole as Handler,
    makeRequest("POST", "/roles", {
      token,
      idempotencyKey: randomUUID(),
      body: roleBody(overrides),
    }),
  );
  assert.equal(created.response.status, 200, JSON.stringify(created.body));
  assertValid(validators.success.createJobRole, created.body, "createJobRole");
  return (created.body as { data: JobRoleDto }).data;
}

test("T20-01 rate change leaves existing attendance rates", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const token = await loginUser(admin);

    const client = await createClientAs(token);
    const project = await createProjectAs(token, {
      kind: "CLIENT",
      clientId: client.id,
    });
    const role = await createRoleAs(token, {
      billRatePaise: 50000,
      costRatePaise: 40000,
      nightAllowancePaise: 5000,
      otherAllowancePaise: 1000,
    });

    const placement = await prisma.placement.create({
      data: {
        org_id: orgId,
        employee_id: employee.id,
        project_id: project.id,
        job_role_id: role.id,
        start_date: new Date("2026-01-01T00:00:00.000Z"),
        cost_rate_paise: BigInt(40000),
        bill_rate_paise: BigInt(50000),
        night_allowance_paise: BigInt(5000),
        other_allowance_paise: BigInt(1000),
      },
    });
    const day = await prisma.attendance_day.create({
      data: {
        org_id: orgId,
        employee_id: employee.id,
        placement_id: placement.id,
        work_date: new Date("2026-02-01T00:00:00.000Z"),
        status: "PRESENT",
        is_night_shift: true,
        cost_rate_paise: BigInt(40000),
        bill_rate_paise: BigInt(50000),
        night_allowance_paise: BigInt(5000),
        other_allowance_paise: BigInt(1000),
        marked_by_id: admin.id,
        mark_source: "WEB",
      },
    });
    const snapshotBefore = await prisma.attendance_day.findUniqueOrThrow({
      where: { id: day.id },
    });

    const updated = await invoke(
      updateJobRole as Handler,
      makeRequest("PATCH", `/roles/${role.id}`, {
        token,
        idempotencyKey: randomUUID(),
        body: {
          ...roleBody({
            code: role.code,
            name: role.name,
            billRatePaise: 70000,
            costRatePaise: 60000,
            nightAllowancePaise: 7000,
            otherAllowancePaise: 2000,
            active: true,
          }),
          version: role.version,
        },
      }),
      { id: role.id },
    );
    assert.equal(updated.response.status, 200, JSON.stringify(updated.body));
    assertValid(validators.success.updateJobRole, updated.body, "updateJobRole");
    const updatedRole = (updated.body as { data: JobRoleDto }).data;
    assert.equal(updatedRole.billRatePaise, 70000);
    assert.equal(updatedRole.costRatePaise, 60000);
    assert.equal(updatedRole.nightAllowancePaise, 7000);
    assert.equal(updatedRole.otherAllowancePaise, 2000);
    assert.equal(updatedRole.version, role.version + 1);

    const placementAfter = await prisma.placement.findUniqueOrThrow({
      where: { id: placement.id },
    });
    assert.equal(placementAfter.cost_rate_paise, BigInt(40000));
    assert.equal(placementAfter.bill_rate_paise, BigInt(50000));
    assert.equal(placementAfter.night_allowance_paise, BigInt(5000));
    assert.equal(placementAfter.other_allowance_paise, BigInt(1000));

    const dayAfter = await prisma.attendance_day.findUniqueOrThrow({
      where: { id: day.id },
    });
    assert.deepEqual(dayAfter, snapshotBefore);
    assert.equal(dayAfter.cost_rate_paise, BigInt(40000));
    assert.equal(dayAfter.bill_rate_paise, BigInt(50000));
    assert.equal(dayAfter.night_allowance_paise, BigInt(5000));
    assert.equal(dayAfter.other_allowance_paise, BigInt(1000));
  });
});

test("T20-02 missing address field returns field error", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);
    const missingAddress = clientBody();
    delete (missingAddress as Record<string, unknown>).addressLine;

    const created = await invoke(
      createClient as Handler,
      makeRequest("POST", "/clients", {
        token,
        idempotencyKey: randomUUID(),
        body: missingAddress,
      }),
    );
    assert.equal(created.response.status, 400);
    assertValid(validators.error, created.body, "missing address");
    assert.equal(created.body.error?.code, "VALIDATION_FAILED");
    assert.ok(
      created.body.error?.fields?.some((field) => field.path === "addressLine"),
      `expected addressLine field error, got ${JSON.stringify(created.body)}`,
    );
    assert.equal(
      await prisma.client.count({ where: { org_id: orgId } }),
      0,
      "invalid client is not stored",
    );

    const existing = await createClientAs(token);
    const missingAddressUpdate = clientBody({ name: existing.name });
    delete (missingAddressUpdate as Record<string, unknown>).addressLine;
    const updated = await invoke(
      updateClient as Handler,
      makeRequest("PATCH", `/clients/${existing.id}`, {
        token,
        idempotencyKey: randomUUID(),
        body: { ...missingAddressUpdate, version: existing.version },
      }),
      { id: existing.id },
    );
    assert.equal(updated.response.status, 400);
    assertValid(validators.error, updated.body, "missing address update");
    assert.equal(updated.body.error?.code, "VALIDATION_FAILED");
    assert.ok(
      updated.body.error?.fields?.some((field) => field.path === "addressLine"),
    );
    const unchanged = await prisma.client.findUniqueOrThrow({
      where: { id: existing.id },
    });
    assert.equal(unchanged.version, 1);
  });
});

test("T20-03 stale version returns VERSION_CONFLICT", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const token = await loginUser(admin);

    const client = await createClientAs(token);
    const clientUpdate = await invoke(
      updateClient as Handler,
      makeRequest("PATCH", `/clients/${client.id}`, {
        token,
        idempotencyKey: randomUUID(),
        body: {
          ...clientBody({ name: "Updated Client Name", status: "ARCHIVED" }),
          version: 1,
        },
      }),
      { id: client.id },
    );
    assert.equal(
      clientUpdate.response.status,
      200,
      JSON.stringify(clientUpdate.body),
    );
    const updatedClient = (clientUpdate.body as { data: ClientDto }).data;
    assert.equal(updatedClient.version, 2);
    assert.equal(updatedClient.status, "ARCHIVED");

    const staleClient = await invoke(
      updateClient as Handler,
      makeRequest("PATCH", `/clients/${client.id}`, {
        token,
        idempotencyKey: randomUUID(),
        body: {
          ...clientBody({ name: "Stale Client Name" }),
          version: 1,
        },
      }),
      { id: client.id },
    );
    assert.equal(staleClient.response.status, 412);
    assertValid(validators.error, staleClient.body, "stale client version");
    assert.equal(staleClient.body.error?.code, "VERSION_CONFLICT");
    assert.equal(staleClient.body.error?.details?.currentVersion, 2);
    assert.equal(staleClient.body.data, undefined);

    const staleClientRow = await prisma.client.findUniqueOrThrow({
      where: { id: client.id },
    });
    assert.equal(staleClientRow.version, 2);
    assert.equal(staleClientRow.name, "Updated Client Name");

    const project = await createProjectAs(token);
    const projectUpdate = await invoke(
      updateProject as Handler,
      makeRequest("PATCH", `/projects/${project.id}`, {
        token,
        idempotencyKey: randomUUID(),
        body: {
          ...projectBody({ name: "Updated Project", status: "COMPLETED" }),
          version: 1,
        },
      }),
      { id: project.id },
    );
    assert.equal(projectUpdate.response.status, 200);
    const staleProject = await invoke(
      updateProject as Handler,
      makeRequest("PATCH", `/projects/${project.id}`, {
        token,
        idempotencyKey: randomUUID(),
        body: {
          ...projectBody({ name: "Stale Project" }),
          version: 1,
        },
      }),
      { id: project.id },
    );
    assert.equal(staleProject.response.status, 412);
    assertValid(validators.error, staleProject.body, "stale project version");
    assert.equal(staleProject.body.error?.code, "VERSION_CONFLICT");
    assert.equal(staleProject.body.error?.details?.currentVersion, 2);

    const role = await createRoleAs(token);
    const roleUpdate = await invoke(
      updateJobRole as Handler,
      makeRequest("PATCH", `/roles/${role.id}`, {
        token,
        idempotencyKey: randomUUID(),
        body: {
          ...roleBody({
            code: role.code,
            name: "Updated Role",
            billRatePaise: 55000,
            costRatePaise: 45000,
            nightAllowancePaise: 5500,
            otherAllowancePaise: 1500,
          }),
          version: 1,
        },
      }),
      { id: role.id },
    );
    assert.equal(roleUpdate.response.status, 200);
    const staleRole = await invoke(
      updateJobRole as Handler,
      makeRequest("PATCH", `/roles/${role.id}`, {
        token,
        idempotencyKey: randomUUID(),
        body: {
          ...roleBody({
            code: role.code,
            name: "Stale Role",
            billRatePaise: 56000,
            costRatePaise: 46000,
            nightAllowancePaise: 5600,
            otherAllowancePaise: 1600,
          }),
          version: 1,
        },
      }),
      { id: role.id },
    );
    assert.equal(staleRole.response.status, 412);
    assertValid(validators.error, staleRole.body, "stale role version");
    assert.equal(staleRole.body.error?.code, "VERSION_CONFLICT");
    assert.equal(staleRole.body.error?.details?.currentVersion, 2);
  });
});

test("T20 clients cover roles, validation, duplicate, archive, pagination, scope and replay", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const users = new Map<TestRole, TestUser>();
    for (const role of ROLES) {
      users.set(role, await createUser(prisma, orgId, role));
    }
    const tokens = new Map<TestRole, string>();
    for (const role of ROLES) {
      tokens.set(role, await loginUser(users.get(role)!));
    }
    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T20 Other ${otherOrgId}` },
    });
    const otherAdmin = await createUser(prisma, otherOrgId, "ADMIN");
    const otherToken = await loginUser(otherAdmin);

    // listClients: SUPER_ADMIN, ADMIN, VIEWER allowed; SUPERVISOR, EMPLOYEE denied.
    for (const role of ROLES) {
      const listed = await invoke(
        listClients as Handler,
        makeRequest("GET", "/clients", { token: tokens.get(role)! }),
      );
      if (role === "SUPER_ADMIN" || role === "ADMIN" || role === "VIEWER") {
        assert.equal(
          listed.response.status,
          200,
          `${role} listClients: ${JSON.stringify(listed.body)}`,
        );
        assertValid(validators.success.listClients, listed.body, `listClients ${role}`);
      } else {
        assert.equal(listed.response.status, 403, `${role} listClients`);
        assertValid(validators.error, listed.body, `listClients forbidden ${role}`);
        assert.equal(listed.body.error?.code, "FORBIDDEN");
      }
    }
    const unauthenticated = await invoke(
      listClients as Handler,
      makeRequest("GET", "/clients"),
    );
    assert.equal(unauthenticated.response.status, 401);
    assert.equal(unauthenticated.body.error?.code, "UNAUTHENTICATED");

    // createClient: SUPER_ADMIN, ADMIN allowed; others forbidden.
    for (const role of ROLES) {
      const result = await invoke(
        createClient as Handler,
        makeRequest("POST", "/clients", {
          token: tokens.get(role)!,
          idempotencyKey: randomUUID(),
          body: clientBody(),
        }),
      );
      if (role === "SUPER_ADMIN" || role === "ADMIN") {
        assert.equal(
          result.response.status,
          200,
          `${role} createClient: ${JSON.stringify(result.body)}`,
        );
        assertValid(
          validators.success.createClient,
          result.body,
          `createClient ${role}`,
        );
      } else {
        assert.equal(result.response.status, 403, `${role} createClient`);
        assertValid(validators.error, result.body, `createClient forbidden ${role}`);
        assert.equal(result.body.error?.code, "FORBIDDEN");
      }
    }
    const adminToken = tokens.get("ADMIN")!;
    const superToken = tokens.get("SUPER_ADMIN")!;
    const viewerToken = tokens.get("VIEWER")!;

    // Idempotent replay and conflict for createClient.
    const createKey = randomUUID();
    const createPayload = clientBody();
    const created = await invoke(
      createClient as Handler,
      makeRequest("POST", "/clients", {
        token: adminToken,
        idempotencyKey: createKey,
        body: createPayload,
      }),
    );
    assert.equal(created.response.status, 200, JSON.stringify(created.body));
    assertValid(validators.success.createClient, created.body, "createClient");
    const createdClient = (created.body as { data: ClientDto }).data;
    assert.equal(createdClient.name, createPayload.name);
    assert.equal(createdClient.addressLine, createPayload.addressLine);
    assert.equal(createdClient.status, "ACTIVE");
    assert.equal(createdClient.version, 1);

    const replayedCreate = await invoke(
      createClient as Handler,
      makeRequest("POST", "/clients", {
        token: adminToken,
        idempotencyKey: createKey,
        body: createPayload,
      }),
    );
    assert.equal(replayedCreate.response.status, 200);
    assert.deepEqual(replayedCreate.body, created.body);
    assert.equal(
      await prisma.client.count({ where: { org_id: orgId, name: createPayload.name } }),
      1,
    );

    const createConflict = await invoke(
      createClient as Handler,
      makeRequest("POST", "/clients", {
        token: adminToken,
        idempotencyKey: createKey,
        body: clientBody(),
      }),
    );
    assert.equal(createConflict.response.status, 409);
    assertValid(validators.error, createConflict.body, "createClient conflict");
    assert.equal(createConflict.body.error?.code, "IDEMPOTENCY_CONFLICT");

    const missingKey = await invoke(
      createClient as Handler,
      makeRequest("POST", "/clients", {
        token: adminToken,
        body: clientBody(),
      }),
    );
    assert.equal(missingKey.response.status, 400);
    assert.equal(missingKey.body.error?.code, "VALIDATION_FAILED");

    // Duplicate name per org and validation errors.
    const duplicate = await invoke(
      createClient as Handler,
      makeRequest("POST", "/clients", {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: createPayload,
      }),
    );
    assert.equal(duplicate.response.status, 409);
    assertValid(validators.error, duplicate.body, "duplicate client");
    assert.equal(duplicate.body.error?.code, "DUPLICATE");

    const invalidPayloads: Array<Record<string, unknown>> = [
      clientBody({ name: "" }),
      clientBody({ stateCode: "MAH" }),
      clientBody({ pinCode: "12" }),
      clientBody({ status: "DELETED" }),
      clientBody({ city: "" }),
    ];
    for (const payload of invalidPayloads) {
      const invalid = await invoke(
        createClient as Handler,
        makeRequest("POST", "/clients", {
          token: adminToken,
          idempotencyKey: randomUUID(),
          body: payload,
        }),
      );
      assert.equal(invalid.response.status, 400);
      assertValid(validators.error, invalid.body, "invalid client");
      assert.equal(invalid.body.error?.code, "VALIDATION_FAILED");
      assert.ok((invalid.body.error?.fields?.length ?? 0) > 0);
    }

    // updateClient roles, replay, archive and cross-org denial.
    let clientVersion = createdClient.version;
    for (const role of ROLES) {
      const result = await invoke(
        updateClient as Handler,
        makeRequest("PATCH", `/clients/${createdClient.id}`, {
          token: tokens.get(role)!,
          idempotencyKey: randomUUID(),
          body: {
            ...clientBody({ name: `Update by ${role}` }),
            version: clientVersion,
          },
        }),
        { id: createdClient.id },
      );
      if (role === "SUPER_ADMIN" || role === "ADMIN") {
        assert.equal(
          result.response.status,
          200,
          `${role} updateClient: ${JSON.stringify(result.body)}`,
        );
        assertValid(
          validators.success.updateClient,
          result.body,
          `updateClient ${role}`,
        );
        const data = (result.body as { data: ClientDto }).data;
        assert.equal(data.version, clientVersion + 1);
        clientVersion = data.version;
      } else {
        assert.equal(result.response.status, 403, `${role} updateClient`);
        assertValid(validators.error, result.body, `updateClient forbidden ${role}`);
        assert.equal(result.body.error?.code, "FORBIDDEN");
      }
    }

    const currentClient = await prisma.client.findUniqueOrThrow({
      where: { id: createdClient.id },
    });
    const updateKey = randomUUID();
    const updatePayload = {
      ...clientBody({ name: `Archived Client ${randomUUID()}`, status: "ARCHIVED" }),
      version: currentClient.version,
    };
    const archived = await invoke(
      updateClient as Handler,
      makeRequest("PATCH", `/clients/${createdClient.id}`, {
        token: adminToken,
        idempotencyKey: updateKey,
        body: updatePayload,
      }),
      { id: createdClient.id },
    );
    assert.equal(archived.response.status, 200, JSON.stringify(archived.body));
    assertValid(validators.success.updateClient, archived.body, "archive client");
    const archivedData = (archived.body as { data: ClientDto }).data;
    assert.equal(archivedData.status, "ARCHIVED");
    assert.equal(archivedData.version, currentClient.version + 1);

    const replayedUpdate = await invoke(
      updateClient as Handler,
      makeRequest("PATCH", `/clients/${createdClient.id}`, {
        token: adminToken,
        idempotencyKey: updateKey,
        body: updatePayload,
      }),
      { id: createdClient.id },
    );
    assert.equal(replayedUpdate.response.status, 200);
    assert.deepEqual(replayedUpdate.body, archived.body);
    const archivedRow = await prisma.client.findUniqueOrThrow({
      where: { id: createdClient.id },
    });
    assert.equal(archivedRow.version, archivedData.version);
    assert.equal(archivedRow.status, "ARCHIVED");

    const conflictUpdate = await invoke(
      updateClient as Handler,
      makeRequest("PATCH", `/clients/${createdClient.id}`, {
        token: adminToken,
        idempotencyKey: updateKey,
        body: {
          ...clientBody({ name: "Different Update" }),
          version: archivedData.version,
        },
      }),
      { id: createdClient.id },
    );
    assert.equal(conflictUpdate.response.status, 409);
    assert.equal(conflictUpdate.body.error?.code, "IDEMPOTENCY_CONFLICT");

    const badId = await invoke(
      updateClient as Handler,
      makeRequest("PATCH", "/clients/not-a-uuid", {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: { ...clientBody(), version: 1 },
      }),
      { id: "not-a-uuid" },
    );
    assert.equal(badId.response.status, 400);
    assert.equal(badId.body.error?.code, "VALIDATION_FAILED");

    const missingId = randomUUID();
    const notFound = await invoke(
      updateClient as Handler,
      makeRequest("PATCH", `/clients/${missingId}`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: { ...clientBody(), version: 1 },
      }),
      { id: missingId },
    );
    assert.equal(notFound.response.status, 404);
    assert.equal(notFound.body.error?.code, "NOT_FOUND");

    const crossOrgUpdate = await invoke(
      updateClient as Handler,
      makeRequest("PATCH", `/clients/${createdClient.id}`, {
        token: otherToken,
        idempotencyKey: randomUUID(),
        body: { ...clientBody(), version: archivedData.version },
      }),
      { id: createdClient.id },
    );
    assert.equal(crossOrgUpdate.response.status, 404);
    assert.equal(crossOrgUpdate.body.error?.code, "NOT_FOUND");

    // Pagination and org scope for listClients.
    await createClientAs(superToken);
    await createClientAs(superToken);
    const totalInOrg = await prisma.client.count({ where: { org_id: orgId } });
    assert.ok(totalInOrg >= 3);
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 20; page += 1) {
      const query = cursor
        ? `/clients?limit=1&cursor=${encodeURIComponent(cursor)}`
        : "/clients?limit=1";
      const listed = await invoke(
        listClients as Handler,
        makeRequest("GET", query, { token: viewerToken }),
      );
      assert.equal(listed.response.status, 200, JSON.stringify(listed.body));
      assertValid(validators.success.listClients, listed.body, "listClients page");
      const rows = (listed.body as { data: ClientDto[] }).data;
      assert.equal(rows.length, 1);
      seen.push(rows[0]!.id);
      if (!listed.body.meta?.hasMore) break;
      assert.equal(typeof listed.body.meta.nextCursor, "string");
      cursor = listed.body.meta.nextCursor;
    }
    assert.equal(new Set(seen).size, seen.length, "cursor pages have no duplicates");
    assert.equal(seen.length, totalInOrg);
    assert.equal(seen.includes(createdClient.id), true, "archived client remains listed");

    const otherListed = await invoke(
      listClients as Handler,
      makeRequest("GET", "/clients", { token: otherToken }),
    );
    assert.equal(otherListed.response.status, 200);
    assert.deepEqual((otherListed.body as { data: ClientDto[] }).data, []);

    const badLimit = await invoke(
      listClients as Handler,
      makeRequest("GET", "/clients?limit=0", { token: adminToken }),
    );
    assert.equal(badLimit.response.status, 400);
    assert.equal(badLimit.body.error?.code, "VALIDATION_FAILED");

    const badCursor = await invoke(
      listClients as Handler,
      makeRequest("GET", "/clients?cursor=bad-cursor", { token: adminToken }),
    );
    assert.equal(badCursor.response.status, 400);
    assert.equal(badCursor.body.error?.code, "VALIDATION_FAILED");

    const auditCount = await prisma.security_audit_log.count({
      where: {
        org_id: orgId,
        action: { in: ["client.create", "client.update"] },
        result: "ALLOW",
      },
    });
    assert.ok(auditCount >= 4, `expected client audits, got ${auditCount}`);
  });
});

test("T20 projects cover roles, internal/client rules, validation, pagination, scope and replay", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const users = new Map<TestRole, TestUser>();
    for (const role of ROLES) {
      users.set(role, await createUser(prisma, orgId, role));
    }
    const tokens = new Map<TestRole, string>();
    for (const role of ROLES) {
      tokens.set(role, await loginUser(users.get(role)!));
    }
    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T20 Other Projects ${otherOrgId}` },
    });
    const otherAdmin = await createUser(prisma, otherOrgId, "ADMIN");
    const otherToken = await loginUser(otherAdmin);
    const otherOrgClient = await createClientAs(otherToken);

    const adminToken = tokens.get("ADMIN")!;
    const superToken = tokens.get("SUPER_ADMIN")!;
    const client = await createClientAs(adminToken);

    // listProjects: SUPER_ADMIN, ADMIN, SUPERVISOR, VIEWER allowed; EMPLOYEE denied.
    for (const role of ROLES) {
      const listed = await invoke(
        listProjects as Handler,
        makeRequest("GET", "/projects", { token: tokens.get(role)! }),
      );
      if (role === "EMPLOYEE") {
        assert.equal(listed.response.status, 403, `${role} listProjects`);
        assertValid(validators.error, listed.body, "listProjects forbidden");
        assert.equal(listed.body.error?.code, "FORBIDDEN");
      } else {
        assert.equal(
          listed.response.status,
          200,
          `${role} listProjects: ${JSON.stringify(listed.body)}`,
        );
        assertValid(validators.success.listProjects, listed.body, `listProjects ${role}`);
      }
    }
    const unauth = await invoke(
      listProjects as Handler,
      makeRequest("GET", "/projects"),
    );
    assert.equal(unauth.response.status, 401);
    assert.equal(unauth.body.error?.code, "UNAUTHENTICATED");

    // createProject roles.
    for (const role of ROLES) {
      const result = await invoke(
        createProject as Handler,
        makeRequest("POST", "/projects", {
          token: tokens.get(role)!,
          idempotencyKey: randomUUID(),
          body: projectBody(),
        }),
      );
      if (role === "SUPER_ADMIN" || role === "ADMIN") {
        assert.equal(
          result.response.status,
          200,
          `${role} createProject: ${JSON.stringify(result.body)}`,
        );
        assertValid(
          validators.success.createProject,
          result.body,
          `createProject ${role}`,
        );
      } else {
        assert.equal(result.response.status, 403, `${role} createProject`);
        assertValid(validators.error, result.body, `createProject forbidden ${role}`);
        assert.equal(result.body.error?.code, "FORBIDDEN");
      }
    }

    // Internal project has no client; client project has one.
    const internal = await createProjectAs(adminToken, { kind: "INTERNAL" });
    assert.equal(internal.kind, "INTERNAL");
    assert.equal(internal.clientId, undefined);
    const internalRow = await prisma.project.findUniqueOrThrow({
      where: { id: internal.id },
    });
    assert.equal(internalRow.client_id, null);

    const clientProject = await createProjectAs(adminToken, {
      kind: "CLIENT",
      clientId: client.id,
      name: `Client Project ${randomUUID()}`,
    });
    assert.equal(clientProject.kind, "CLIENT");
    assert.equal(clientProject.clientId, client.id);
    assert.equal(clientProject.startDate, "2026-01-01");
    assert.equal(clientProject.endDate, "2026-12-31");
    assert.equal(clientProject.status, "ACTIVE");
    assert.equal(clientProject.version, 1);
    assert.equal(clientProject.siteAddress, "Plot 5, Industrial Area");

    const missingClient = await invoke(
      createProject as Handler,
      makeRequest("POST", "/projects", {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: projectBody({ kind: "CLIENT" }),
      }),
    );
    assert.equal(missingClient.response.status, 400);
    assertValid(validators.error, missingClient.body, "client project without client");
    assert.equal(missingClient.body.error?.code, "VALIDATION_FAILED");
    assert.ok(
      missingClient.body.error?.fields?.some((field) => field.path === "clientId"),
    );

    const internalWithClient = await invoke(
      createProject as Handler,
      makeRequest("POST", "/projects", {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: projectBody({ kind: "INTERNAL", clientId: client.id }),
      }),
    );
    assert.equal(internalWithClient.response.status, 400);
    assertValid(validators.error, internalWithClient.body, "internal project with client");
    assert.equal(internalWithClient.body.error?.code, "VALIDATION_FAILED");
    assert.ok(
      internalWithClient.body.error?.fields?.some(
        (field) => field.path === "clientId",
      ),
    );

    const foreignClient = await invoke(
      createProject as Handler,
      makeRequest("POST", "/projects", {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: projectBody({ kind: "CLIENT", clientId: otherOrgClient.id }),
      }),
    );
    assert.equal(foreignClient.response.status, 400);
    assert.equal(foreignClient.body.error?.code, "VALIDATION_FAILED");
    assert.ok(
      foreignClient.body.error?.fields?.some((field) => field.path === "clientId"),
    );

    const unknownClient = await invoke(
      createProject as Handler,
      makeRequest("POST", "/projects", {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: projectBody({ kind: "CLIENT", clientId: randomUUID() }),
      }),
    );
    assert.equal(unknownClient.response.status, 400);
    assert.ok(
      unknownClient.body.error?.fields?.some((field) => field.path === "clientId"),
    );

    // Project input validation.
    const invalidProjects: Array<Record<string, unknown>> = [
      projectBody({ kind: "UNKNOWN" }),
      projectBody({ status: "ARCHIVED" }),
      projectBody({ name: "" }),
      projectBody({ startDate: "2026-02-30" }),
      projectBody({ startDate: "2026-05-01", endDate: "2026-04-30" }),
      projectBody({ siteStateCode: "MAH" }),
      projectBody({ clientId: "not-a-uuid" }),
    ];
    for (const payload of invalidProjects) {
      const invalid = await invoke(
        createProject as Handler,
        makeRequest("POST", "/projects", {
          token: adminToken,
          idempotencyKey: randomUUID(),
          body: payload,
        }),
      );
      assert.equal(invalid.response.status, 400, JSON.stringify(payload));
      assertValid(validators.error, invalid.body, "invalid project");
      assert.equal(invalid.body.error?.code, "VALIDATION_FAILED");
      assert.ok((invalid.body.error?.fields?.length ?? 0) > 0);
    }

    // createProject replay and conflict.
    const createKey = randomUUID();
    const createPayload = projectBody({ kind: "CLIENT", clientId: client.id });
    const created = await invoke(
      createProject as Handler,
      makeRequest("POST", "/projects", {
        token: adminToken,
        idempotencyKey: createKey,
        body: createPayload,
      }),
    );
    assert.equal(created.response.status, 200, JSON.stringify(created.body));
    const createdProject = (created.body as { data: ProjectDto }).data;
    const replayed = await invoke(
      createProject as Handler,
      makeRequest("POST", "/projects", {
        token: adminToken,
        idempotencyKey: createKey,
        body: createPayload,
      }),
    );
    assert.equal(replayed.response.status, 200);
    assert.deepEqual(replayed.body, created.body);
    assert.equal(
      await prisma.project.count({
        where: { org_id: orgId, id: createdProject.id },
      }),
      1,
    );
    const conflict = await invoke(
      createProject as Handler,
      makeRequest("POST", "/projects", {
        token: adminToken,
        idempotencyKey: createKey,
        body: projectBody(),
      }),
    );
    assert.equal(conflict.response.status, 409);
    assert.equal(conflict.body.error?.code, "IDEMPOTENCY_CONFLICT");

    const missingKey = await invoke(
      createProject as Handler,
      makeRequest("POST", "/projects", {
        token: adminToken,
        body: projectBody(),
      }),
    );
    assert.equal(missingKey.response.status, 400);
    assert.equal(missingKey.body.error?.code, "VALIDATION_FAILED");

    // updateProject roles, close/archive via status, replay and scope.
    const updateKey = randomUUID();
    const updatePayload = {
      ...projectBody({
        kind: "CLIENT",
        clientId: client.id,
        name: `Completed Project ${randomUUID()}`,
        status: "COMPLETED",
        startDate: "2026-01-01",
        endDate: "2026-06-30",
      }),
      version: createdProject.version,
    };
    const updated = await invoke(
      updateProject as Handler,
      makeRequest("PATCH", `/projects/${createdProject.id}`, {
        token: adminToken,
        idempotencyKey: updateKey,
        body: updatePayload,
      }),
      { id: createdProject.id },
    );
    assert.equal(updated.response.status, 200, JSON.stringify(updated.body));
    assertValid(validators.success.updateProject, updated.body, "updateProject");
    const updatedProject = (updated.body as { data: ProjectDto }).data;
    assert.equal(updatedProject.status, "COMPLETED");
    assert.equal(updatedProject.version, createdProject.version + 1);
    assert.equal(updatedProject.endDate, "2026-06-30");

    const replayUpdate = await invoke(
      updateProject as Handler,
      makeRequest("PATCH", `/projects/${createdProject.id}`, {
        token: adminToken,
        idempotencyKey: updateKey,
        body: updatePayload,
      }),
      { id: createdProject.id },
    );
    assert.equal(replayUpdate.response.status, 200);
    assert.deepEqual(replayUpdate.body, updated.body);

    let projectVersion = updatedProject.version;
    for (const role of ROLES) {
      const result = await invoke(
        updateProject as Handler,
        makeRequest("PATCH", `/projects/${createdProject.id}`, {
          token: tokens.get(role)!,
          idempotencyKey: randomUUID(),
          body: {
            ...projectBody({ kind: "CLIENT", clientId: client.id }),
            version: projectVersion,
          },
        }),
        { id: createdProject.id },
      );
      if (role === "SUPER_ADMIN" || role === "ADMIN") {
        assert.equal(result.response.status, 200, `${role} updateProject`);
        assertValid(
          validators.success.updateProject,
          result.body,
          `updateProject ${role}`,
        );
        const data = (result.body as { data: ProjectDto }).data;
        assert.equal(data.version, projectVersion + 1);
        projectVersion = data.version;
      } else {
        assert.equal(result.response.status, 403, `${role} updateProject`);
        assertValid(validators.error, result.body, "updateProject forbidden");
        assert.equal(result.body.error?.code, "FORBIDDEN");
      }
    }

    const crossOrg = await invoke(
      updateProject as Handler,
      makeRequest("PATCH", `/projects/${createdProject.id}`, {
        token: otherToken,
        idempotencyKey: randomUUID(),
        body: { ...projectBody(), version: 2 },
      }),
      { id: createdProject.id },
    );
    assert.equal(crossOrg.response.status, 404);
    assert.equal(crossOrg.body.error?.code, "NOT_FOUND");

    const missingProjectId = randomUUID();
    const missingProject = await invoke(
      updateProject as Handler,
      makeRequest("PATCH", `/projects/${missingProjectId}`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: { ...projectBody(), version: 1 },
      }),
      { id: missingProjectId },
    );
    assert.equal(missingProject.response.status, 404);
    assert.equal(missingProject.body.error?.code, "NOT_FOUND");

    const badProjectId = await invoke(
      updateProject as Handler,
      makeRequest("PATCH", "/projects/not-a-uuid", {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: { ...projectBody(), version: 1 },
      }),
      { id: "not-a-uuid" },
    );
    assert.equal(badProjectId.response.status, 400);
    assert.equal(badProjectId.body.error?.code, "VALIDATION_FAILED");

    const closedRow = await prisma.project.findUniqueOrThrow({
      where: { id: createdProject.id },
    });
    assert.notEqual(closedRow.status, undefined);

    // listProjects pagination + org scope.
    await createProjectAs(superToken);
    const totalInOrg = await prisma.project.count({ where: { org_id: orgId } });
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 30; page += 1) {
      const query = cursor
        ? `/projects?limit=1&cursor=${encodeURIComponent(cursor)}`
        : "/projects?limit=1";
      const listed = await invoke(
        listProjects as Handler,
        makeRequest("GET", query, { token: tokens.get("VIEWER")! }),
      );
      assert.equal(listed.response.status, 200, JSON.stringify(listed.body));
      assertValid(validators.success.listProjects, listed.body, "listProjects page");
      const rows = (listed.body as { data: ProjectDto[] }).data;
      assert.equal(rows.length, 1);
      seen.push(rows[0]!.id);
      if (!listed.body.meta?.hasMore) break;
      cursor = listed.body.meta.nextCursor;
    }
    assert.equal(new Set(seen).size, seen.length);
    assert.equal(seen.length, totalInOrg);

    const otherListed = await invoke(
      listProjects as Handler,
      makeRequest("GET", "/projects", { token: otherToken }),
    );
    assert.equal(otherListed.response.status, 200);
    assert.deepEqual((otherListed.body as { data: ProjectDto[] }).data, []);

    const badLimit = await invoke(
      listProjects as Handler,
      makeRequest("GET", "/projects?limit=500", { token: adminToken }),
    );
    assert.equal(badLimit.response.status, 400);
    assert.equal(badLimit.body.error?.code, "VALIDATION_FAILED");

    const auditCount = await prisma.security_audit_log.count({
      where: {
        org_id: orgId,
        action: { in: ["project.create", "project.update"] },
        result: "ALLOW",
      },
    });
    assert.ok(auditCount >= 4, `expected project audits, got ${auditCount}`);
  });
});

test("T20 roles cover roles, paise validation, replay, archive and scope", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const users = new Map<TestRole, TestUser>();
    for (const role of ROLES) {
      users.set(role, await createUser(prisma, orgId, role));
    }
    const tokens = new Map<TestRole, string>();
    for (const role of ROLES) {
      tokens.set(role, await loginUser(users.get(role)!));
    }
    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T20 Other Roles ${otherOrgId}` },
    });
    const otherAdmin = await createUser(prisma, otherOrgId, "ADMIN");
    const otherToken = await loginUser(otherAdmin);

    // listJobRoles: SUPER_ADMIN, ADMIN allowed; others forbidden.
    for (const role of ROLES) {
      const listed = await invoke(
        listJobRoles as Handler,
        makeRequest("GET", "/roles", { token: tokens.get(role)! }),
      );
      if (role === "SUPER_ADMIN" || role === "ADMIN") {
        assert.equal(
          listed.response.status,
          200,
          `${role} listJobRoles: ${JSON.stringify(listed.body)}`,
        );
        assertValid(validators.success.listJobRoles, listed.body, `listJobRoles ${role}`);
      } else {
        assert.equal(listed.response.status, 403, `${role} listJobRoles`);
        assertValid(validators.error, listed.body, "listJobRoles forbidden");
        assert.equal(listed.body.error?.code, "FORBIDDEN");
      }
    }
    const unauth = await invoke(
      listJobRoles as Handler,
      makeRequest("GET", "/roles"),
    );
    assert.equal(unauth.response.status, 401);
    assert.equal(unauth.body.error?.code, "UNAUTHENTICATED");

    // createJobRole roles.
    const adminToken = tokens.get("ADMIN")!;
    for (const role of ROLES) {
      const result = await invoke(
        createJobRole as Handler,
        makeRequest("POST", "/roles", {
          token: tokens.get(role)!,
          idempotencyKey: randomUUID(),
          body: roleBody(),
        }),
      );
      if (role === "SUPER_ADMIN" || role === "ADMIN") {
        assert.equal(
          result.response.status,
          200,
          `${role} createJobRole: ${JSON.stringify(result.body)}`,
        );
        assertValid(
          validators.success.createJobRole,
          result.body,
          `createJobRole ${role}`,
        );
      } else {
        assert.equal(result.response.status, 403, `${role} createJobRole`);
        assertValid(validators.error, result.body, "createJobRole forbidden");
        assert.equal(result.body.error?.code, "FORBIDDEN");
      }
    }

    // Code normalization, validation and duplicates.
    const created = await invoke(
      createJobRole as Handler,
      makeRequest("POST", "/roles", {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: roleBody({
          code: "  helper_one  ",
          name: "Helper One",
          billRatePaise: 12345,
          costRatePaise: 11111,
          nightAllowancePaise: 222,
          otherAllowancePaise: 333,
        }),
      }),
    );
    assert.equal(created.response.status, 200, JSON.stringify(created.body));
    assertValid(validators.success.createJobRole, created.body, "normalize role");
    const helperRole = (created.body as { data: JobRoleDto }).data;
    assert.equal(helperRole.code, "HELPER_ONE");
    assert.equal(helperRole.name, "Helper One");
    assert.equal(helperRole.billRatePaise, 12345);
    assert.equal(helperRole.costRatePaise, 11111);
    assert.equal(helperRole.nightAllowancePaise, 222);
    assert.equal(helperRole.otherAllowancePaise, 333);
    assert.equal(helperRole.active, true);
    assert.equal(helperRole.version, 1);

    const duplicate = await invoke(
      createJobRole as Handler,
      makeRequest("POST", "/roles", {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: roleBody({ code: " helper_one ", name: "Other Helper" }),
      }),
    );
    assert.equal(duplicate.response.status, 409);
    assertValid(validators.error, duplicate.body, "duplicate role");
    assert.equal(duplicate.body.error?.code, "DUPLICATE");

    const invalidRoles: Array<Record<string, unknown>> = [
      roleBody({ code: "BAD CODE" }),
      roleBody({ code: "" }),
      roleBody({ name: "" }),
      roleBody({ billRatePaise: -1 }),
      roleBody({ costRatePaise: 10.5 }),
      roleBody({ nightAllowancePaise: 0.25 }),
      roleBody({ otherAllowancePaise: Number.MAX_SAFE_INTEGER + 1 }),
      { code: "MISSING_RATES", name: "Missing Rates" },
    ];
    for (const payload of invalidRoles) {
      const invalid = await invoke(
        createJobRole as Handler,
        makeRequest("POST", "/roles", {
          token: adminToken,
          idempotencyKey: randomUUID(),
          body: payload,
        }),
      );
      assert.equal(invalid.response.status, 400, JSON.stringify(payload));
      assertValid(validators.error, invalid.body, "invalid role");
      assert.equal(invalid.body.error?.code, "VALIDATION_FAILED");
      assert.ok((invalid.body.error?.fields?.length ?? 0) > 0);
    }

    // Idempotent create replay/conflict.
    const createKey = randomUUID();
    const createPayload = roleBody();
    const replayCreated = await invoke(
      createJobRole as Handler,
      makeRequest("POST", "/roles", {
        token: adminToken,
        idempotencyKey: createKey,
        body: createPayload,
      }),
    );
    assert.equal(replayCreated.response.status, 200);
    const replayed = await invoke(
      createJobRole as Handler,
      makeRequest("POST", "/roles", {
        token: adminToken,
        idempotencyKey: createKey,
        body: createPayload,
      }),
    );
    assert.equal(replayed.response.status, 200);
    assert.deepEqual(replayed.body, replayCreated.body);
    assert.equal(
      await prisma.job_role.count({
        where: { org_id: orgId, id: (replayCreated.body as { data: JobRoleDto }).data.id },
      }),
      1,
    );
    const conflict = await invoke(
      createJobRole as Handler,
      makeRequest("POST", "/roles", {
        token: adminToken,
        idempotencyKey: createKey,
        body: roleBody(),
      }),
    );
    assert.equal(conflict.response.status, 409);
    assert.equal(conflict.body.error?.code, "IDEMPOTENCY_CONFLICT");

    // updateJobRole roles, archive via active=false, replay, invalid input and scope.
    const updateKey = randomUUID();
    const updatePayload = {
      ...roleBody({
        code: helperRole.code,
        name: "Helper Archived",
        billRatePaise: 23456,
        costRatePaise: 12345,
        nightAllowancePaise: 444,
        otherAllowancePaise: 555,
        active: false,
      }),
      version: helperRole.version,
    };
    const updated = await invoke(
      updateJobRole as Handler,
      makeRequest("PATCH", `/roles/${helperRole.id}`, {
        token: adminToken,
        idempotencyKey: updateKey,
        body: updatePayload,
      }),
      { id: helperRole.id },
    );
    assert.equal(updated.response.status, 200, JSON.stringify(updated.body));
    assertValid(validators.success.updateJobRole, updated.body, "updateJobRole");
    const updatedRole = (updated.body as { data: JobRoleDto }).data;
    assert.equal(updatedRole.name, "Helper Archived");
    assert.equal(updatedRole.billRatePaise, 23456);
    assert.equal(updatedRole.costRatePaise, 12345);
    assert.equal(updatedRole.active, false);
    assert.equal(updatedRole.version, helperRole.version + 1);

    const replayUpdate = await invoke(
      updateJobRole as Handler,
      makeRequest("PATCH", `/roles/${helperRole.id}`, {
        token: adminToken,
        idempotencyKey: updateKey,
        body: updatePayload,
      }),
      { id: helperRole.id },
    );
    assert.equal(replayUpdate.response.status, 200);
    assert.deepEqual(replayUpdate.body, updated.body);
    const archivedRow = await prisma.job_role.findUniqueOrThrow({
      where: { id: helperRole.id },
    });
    assert.equal(archivedRow.active, false);
    assert.equal(archivedRow.version, updatedRole.version);

    let roleVersion = updatedRole.version;
    for (const role of ROLES) {
      const result = await invoke(
        updateJobRole as Handler,
        makeRequest("PATCH", `/roles/${helperRole.id}`, {
          token: tokens.get(role)!,
          idempotencyKey: randomUUID(),
          body: {
            ...roleBody({ code: helperRole.code, name: `Update by ${role}` }),
            version: roleVersion,
          },
        }),
        { id: helperRole.id },
      );
      if (role === "SUPER_ADMIN" || role === "ADMIN") {
        assert.equal(result.response.status, 200, `${role} updateJobRole`);
        assertValid(
          validators.success.updateJobRole,
          result.body,
          `updateJobRole ${role}`,
        );
        const data = (result.body as { data: JobRoleDto }).data;
        assert.equal(data.version, roleVersion + 1);
        roleVersion = data.version;
      } else {
        assert.equal(result.response.status, 403, `${role} updateJobRole`);
        assertValid(validators.error, result.body, "updateJobRole forbidden");
        assert.equal(result.body.error?.code, "FORBIDDEN");
      }
    }

    const currentRole = await prisma.job_role.findUniqueOrThrow({
      where: { id: helperRole.id },
    });
    const invalidUpdate = await invoke(
      updateJobRole as Handler,
      makeRequest("PATCH", `/roles/${helperRole.id}`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: {
          ...roleBody({
            code: helperRole.code,
            name: "Invalid Rate",
            billRatePaise: -50,
          }),
          version: currentRole.version,
        },
      }),
      { id: helperRole.id },
    );
    assert.equal(invalidUpdate.response.status, 400);
    assertValid(validators.error, invalidUpdate.body, "invalid role update");
    assert.equal(invalidUpdate.body.error?.code, "VALIDATION_FAILED");

    const crossOrg = await invoke(
      updateJobRole as Handler,
      makeRequest("PATCH", `/roles/${helperRole.id}`, {
        token: otherToken,
        idempotencyKey: randomUUID(),
        body: {
          ...roleBody({ code: helperRole.code }),
          version: currentRole.version,
        },
      }),
      { id: helperRole.id },
    );
    assert.equal(crossOrg.response.status, 404);
    assert.equal(crossOrg.body.error?.code, "NOT_FOUND");

    const missingRoleId = randomUUID();
    const missingRole = await invoke(
      updateJobRole as Handler,
      makeRequest("PATCH", `/roles/${missingRoleId}`, {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: { ...roleBody(), version: 1 },
      }),
      { id: missingRoleId },
    );
    assert.equal(missingRole.response.status, 404);
    assert.equal(missingRole.body.error?.code, "NOT_FOUND");

    const badRoleId = await invoke(
      updateJobRole as Handler,
      makeRequest("PATCH", "/roles/not-a-uuid", {
        token: adminToken,
        idempotencyKey: randomUUID(),
        body: { ...roleBody(), version: 1 },
      }),
      { id: "not-a-uuid" },
    );
    assert.equal(badRoleId.response.status, 400);
    assert.equal(badRoleId.body.error?.code, "VALIDATION_FAILED");

    // listJobRoles pagination + org scope.
    await createRoleAs(tokens.get("SUPER_ADMIN")!);
    await createRoleAs(tokens.get("SUPER_ADMIN")!);
    const totalInOrg = await prisma.job_role.count({ where: { org_id: orgId } });
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 30; page += 1) {
      const query = cursor
        ? `/roles?limit=1&cursor=${encodeURIComponent(cursor)}`
        : "/roles?limit=1";
      const listed = await invoke(
        listJobRoles as Handler,
        makeRequest("GET", query, { token: adminToken }),
      );
      assert.equal(listed.response.status, 200, JSON.stringify(listed.body));
      assertValid(validators.success.listJobRoles, listed.body, "listJobRoles page");
      const rows = (listed.body as { data: JobRoleDto[] }).data;
      assert.equal(rows.length, 1);
      seen.push(rows[0]!.id);
      if (!listed.body.meta?.hasMore) break;
      cursor = listed.body.meta.nextCursor;
    }
    assert.equal(new Set(seen).size, seen.length);
    assert.equal(seen.length, totalInOrg);

    const otherListed = await invoke(
      listJobRoles as Handler,
      makeRequest("GET", "/roles", { token: otherToken }),
    );
    assert.equal(otherListed.response.status, 200);
    assert.deepEqual((otherListed.body as { data: JobRoleDto[] }).data, []);

    const badCursor = await invoke(
      listJobRoles as Handler,
      makeRequest("GET", "/roles?cursor=bad-cursor", { token: adminToken }),
    );
    assert.equal(badCursor.response.status, 400);
    assert.equal(badCursor.body.error?.code, "VALIDATION_FAILED");

    const auditCount = await prisma.security_audit_log.count({
      where: {
        org_id: orgId,
        action: { in: ["jobRole.create", "jobRole.update"] },
        result: "ALLOW",
      },
    });
    assert.ok(auditCount >= 4, `expected role audits, got ${auditCount}`);
  });
});
