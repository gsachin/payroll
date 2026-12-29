import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomInt, randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import test, { after, before } from "node:test";

import bcrypt from "bcryptjs";

import { setPin } from "../src/server/domain/identity/stepUpService";
import { DomainError } from "../src/server/platform/errors";
import { createTargetPrisma } from "../src/server/platform/db";
import { disconnectTargetPrisma } from "../src/server/platform/runtime";
import {
  archivePersonCore,
  commitImportActionCore,
  createClientCore,
  createJobRoleCore,
  createPersonCore,
  createPlacementCore,
  createProjectCore,
  deleteTestPersonCore,
  updateClientCore,
  updateJobRoleCore,
  updateOrganizationCore,
  updatePersonCore,
  updatePlacementCore,
  updatePreferencesCore,
  updateProjectCore,
  uploadImportActionCore,
  webLoginActionCore,
  webLogoutActionCore,
  type ActionContext,
} from "../src/server/web/actions-core";
import {
  getPersonView,
  getSettingsView,
  listClientsView,
  listJobRolesView,
  listPeopleView,
  listPlacementsView,
  listProjectsView,
} from "../src/server/web/queries";
import { resolveWebSession } from "../src/server/web/session-core";

const root = process.cwd();
const adminUrl = process.env.TARGET_DATABASE_URL;
const psqlBin = process.env.PSQL_BIN ?? "psql";
const prismaBin = path.join(root, "node_modules", ".bin", "prisma");
const BUCKET = "w01-private-bucket";
const CSV_TYPE = "text/csv";
const XLSX_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

process.env.AUTH_SECRET ??= "w01-test-secret-0123456789abcdef";
process.env.PII_ENCRYPTION_KEY ??= Buffer.alloc(32, 11).toString("base64");

const ROLES = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "EMPLOYEE",
  "VIEWER",
] as const;
type TestRole = (typeof ROLES)[number];

type StoredObject = { body: Buffer; contentType: string | null };
const storedObjects = new Map<string, StoredObject>();
let storageServer: ReturnType<typeof createServer> | null = null;

function readBody(request: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

function handleStorage(
  request: IncomingMessage,
  response: ServerResponse,
  body: Buffer,
) {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0] !== BUCKET || parts.length < 2) {
    response.writeHead(404).end();
    return;
  }
  const key = parts.slice(1).map(decodeURIComponent).join("/");
  if (url.searchParams.get("X-Amz-Signature") === null) {
    response.writeHead(403).end("unsigned");
    return;
  }
  if (request.method === "PUT") {
    storedObjects.set(key, {
      body,
      contentType: request.headers["content-type"] ?? null,
    });
    response.writeHead(200).end();
    return;
  }
  const stored = storedObjects.get(key);
  if (!stored) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, {
    "content-type": stored.contentType ?? "application/octet-stream",
    "content-length": String(stored.body.length),
  });
  response.end(stored.body);
}

before(async () => {
  storageServer = createServer((request, response) => {
    void readBody(request).then((body) => handleStorage(request, response, body));
  });
  await new Promise<void>((resolve) => {
    storageServer!.listen(0, "127.0.0.1", () => resolve());
  });
  const address = storageServer.address();
  if (!address || typeof address === "string") {
    throw new Error("storage test server did not bind a port");
  }
  process.env.FILE_STORAGE_ENDPOINT = `http://127.0.0.1:${address.port}`;
  process.env.FILE_STORAGE_BUCKET = BUCKET;
  process.env.FILE_STORAGE_REGION = "ap-south-1";
  process.env.FILE_STORAGE_ACCESS_KEY_ID = "w01-access-key";
  process.env.FILE_STORAGE_SECRET_ACCESS_KEY = "w01-secret-key";
});

after(async () => {
  await disconnectTargetPrisma();
  if (storageServer) {
    await new Promise<void>((resolve, reject) => {
      storageServer!.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

function requireAdminUrl(): string {
  if (!adminUrl) {
    throw new Error(
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for W01 tests",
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
  const name = `erp_w01_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
      data: { id: orgId, name: `W01 Organization ${orgId}` },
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

const PASSWORD = "Password123!";

async function createUser(
  prisma: TestPrisma,
  orgId: string,
  role: TestRole,
): Promise<TestUser> {
  const id = randomUUID();
  const email = `w01-${role.toLowerCase()}-${id}@example.test`;
  await prisma.user_account.create({
    data: {
      id,
      org_id: orgId,
      role,
      full_name: `W01 ${role}`,
      email,
      password_hash: await bcrypt.hash(PASSWORD, 4),
      status: "ACTIVE",
      joined_on: new Date("2026-01-01T00:00:00.000Z"),
    },
  });
  await prisma.$executeRaw`
    INSERT INTO user_scope (user_id, scope_type, scope_id)
    VALUES (${id}::uuid, 'ORG', NULL)
  `;
  return { id, email, password: PASSWORD, role };
}

let ipCounter = 10;

function nextIp(): string {
  ipCounter += 1;
  return `203.0.113.${ipCounter}`;
}

type LoggedIn = {
  token: string;
  ctx: ActionContext;
};

async function loginAs(prisma: TestPrisma, user: TestUser): Promise<LoggedIn> {
  const result = await webLoginActionCore(
    prisma,
    { identifier: user.email, password: user.password },
    {
      requestId: randomUUID(),
      ip: nextIp(),
      deviceId: `web-${user.id}`,
    },
  );
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok) {
    throw new Error("login failed");
  }
  const token = result.data.tokens.accessToken;
  const session = await resolveWebSession(prisma, token);
  assert.ok(session, "cookie token resolves to a web session");
  return {
    token,
    ctx: {
      prisma,
      actor: session.actor,
      sessionId: session.sessionId,
      requestId: randomUUID(),
      ip: nextIp(),
    },
  };
}

function uniqueMobile(): string {
  return `9${randomInt(0, 1_000_000_000).toString().padStart(9, "0")}`;
}

function csvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function csvBuffer(rows: string[][]): Buffer {
  return Buffer.from(
    `${rows.map((row) => row.map(csvCell).join(",")).join("\n")}\n`,
    "utf8",
  );
}

const IMPORT_HEADER = [
  "full name",
  "role",
  "email",
  "mobile",
  "joining date",
  "bank account name",
  "bank account number",
  "ifsc code",
  "aadhaar number",
  "address",
];

function personBody(overrides: Record<string, unknown> = {}) {
  const suffix = randomUUID().slice(0, 8);
  return {
    fullName: `W01 Person ${suffix}`,
    role: "EMPLOYEE",
    email: `w01-person-${suffix}@example.test`,
    mobile: uniqueMobile(),
    joinedOn: "2026-01-15",
    address: "12 Main Road",
    ...overrides,
  };
}

function clientBody(overrides: Record<string, unknown> = {}) {
  const suffix = randomUUID().slice(0, 8);
  return {
    name: `W01 Client ${suffix}`,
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
    name: `W01 Project ${randomUUID().slice(0, 8)}`,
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
    code: `W01_${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`,
    name: "Helper",
    billRatePaise: 50000,
    costRatePaise: 40000,
    nightAllowancePaise: 5000,
    otherAllowancePaise: 1000,
    active: true,
    ...overrides,
  };
}

function placementBody(
  input: {
    employeeId: string;
    projectId: string;
    jobRoleId: string;
  },
  overrides: Record<string, unknown> = {},
) {
  return {
    ...input,
    startDate: "2026-02-01",
    endDate: "2026-06-30",
    billRatePaise: 60000,
    costRatePaise: 45000,
    nightAllowancePaise: 4000,
    otherAllowancePaise: 500,
    defaultNightShift: false,
    weeklyOffDays: [6, 7],
    ...overrides,
  };
}

function assertOk<T>(
  result: { ok: true; data: T } | { ok: false; error: { code: string; message: string } },
  label: string,
): T {
  assert.equal(
    result.ok,
    true,
    `${label} failed: ${JSON.stringify(result)}`,
  );
  if (!result.ok) {
    throw new Error(`${label} failed`);
  }
  return result.data;
}

test("W01-01 end-to-end happy path per screen", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const loggedIn = await loginAs(prisma, admin);
    const { ctx, token } = loggedIn;

    assert.equal(ctx.actor.role, "ADMIN");
    assert.equal(ctx.actor.orgId, orgId);

    // Settings: account, preferences and organization.
    const settings = await getSettingsView(prisma, ctx.actor, randomUUID());
    assert.equal(settings.me.fullName, "W01 ADMIN");
    assert.equal(settings.me.orgName.startsWith("W01 Organization"), true);
    const preferences = assertOk(
      await updatePreferencesCore(ctx, { locale: "hi", notificationPrefs: { email: true } }),
      "updatePreferences",
    );
    assert.equal(preferences.locale, "hi");
    const organization = assertOk(
      await updateOrganizationCore(ctx, {
        name: "W01 Updated Organization",
        city: "Pune",
        state: "Maharashtra",
        stateCode: "MH",
        pinCode: "411001",
        version: settings.organization.version,
      }),
      "updateOrganization",
    );
    assert.equal(organization.name, "W01 Updated Organization");
    assert.equal(organization.version, 2);

    // People: create, list, get, update, archive and delete-test with step-up.
    const pinResult = await setPin(
      prisma,
      ctx.actor,
      { password: PASSWORD, pin: "1234" },
      { requestId: randomUUID() },
    );
    assert.equal(pinResult.ok, true, "setPin failed");
    const person = assertOk(
      await createPersonCore(ctx, personBody()),
      "createPerson",
    );
    assert.equal(person.version, 1);
    const people = await listPeopleView(
      prisma,
      ctx.actor,
      { q: person.email },
      randomUUID(),
    );
    assert.equal(people.data.some((row) => row.id === person.id), true);
    const personView = await getPersonView(
      prisma,
      ctx.actor,
      person.id,
      randomUUID(),
    );
    assert.equal(personView.id, person.id);
    const updatedPerson = assertOk(
      await updatePersonCore(
        ctx,
        person.id,
        { fullName: "W01 Person Updated", version: person.version },
        "1234",
      ),
      "updatePerson",
    );
    assert.equal(updatedPerson.fullName, "W01 Person Updated");
    assert.equal(updatedPerson.version, 2);
    const archived = assertOk(
      await archivePersonCore(
        ctx,
        person.id,
        { reason: "No longer active", version: updatedPerson.version },
        "1234",
      ),
      "archivePerson",
    );
    assert.equal(archived.status, "ARCHIVED");

    const temporary = assertOk(
      await createPersonCore(ctx, personBody()),
      "create temporary person",
    );
    assertOk(
      await deleteTestPersonCore(ctx, temporary.id, "1234"),
      "deleteTestPerson",
    );
    const remaining = await listPeopleView(
      prisma,
      ctx.actor,
      { q: temporary.email },
      randomUUID(),
    );
    assert.equal(remaining.data.length, 0);

    // Import spreadsheet: upload, preview and commit.
    const importEmail = `w01-import-${randomUUID().slice(0, 8)}@example.test`;
    const csv = csvBuffer([
      IMPORT_HEADER,
      [
        "W01 Imported Person",
        "EMPLOYEE",
        importEmail,
        uniqueMobile(),
        "2026-02-01",
        "",
        "",
        "",
        "",
        "Imported address",
      ],
    ]);
    const uploaded = assertOk(
      await uploadImportActionCore(ctx, {
        fileName: "people.csv",
        contentType: CSV_TYPE,
        bytes: csv,
      }),
      "uploadImport",
    );
    assert.equal(uploaded.preview.createCount, 1);
    assert.equal(uploaded.preview.rows[0]?.action, "CREATE");
    const imported = assertOk(
      await commitImportActionCore(ctx, uploaded.preview.batchId),
      "commitImport",
    );
    assert.equal(imported.createCount, 1);
    const importedPeople = await listPeopleView(
      prisma,
      ctx.actor,
      { q: importEmail },
      randomUUID(),
    );
    assert.equal(importedPeople.data.length, 1);

    // Clients: create, list and update.
    const client = assertOk(
      await createClientCore(ctx, clientBody()),
      "createClient",
    );
    assert.equal(client.status, "ACTIVE");
    const clients = await listClientsView(
      prisma,
      ctx.actor,
      {},
      randomUUID(),
    );
    assert.equal(clients.data.some((row) => row.id === client.id), true);
    const updatedClient = assertOk(
      await updateClientCore(ctx, client.id, {
        ...clientBody({ name: `${client.name} Updated` }),
        version: client.version,
      }),
      "updateClient",
    );
    assert.equal(updatedClient.name.endsWith("Updated"), true);
    assert.equal(updatedClient.version, 2);

    // Projects: client project, internal project (N-04), list and update.
    const clientProject = assertOk(
      await createProjectCore(ctx, projectBody({
        kind: "CLIENT",
        clientId: client.id,
      })),
      "create client project",
    );
    const internalProject = assertOk(
      await createProjectCore(ctx, projectBody({ kind: "INTERNAL" })),
      "create internal project",
    );
    assert.equal("clientId" in internalProject, false);
    const projects = await listProjectsView(
      prisma,
      ctx.actor,
      {},
      randomUUID(),
    );
    assert.equal(projects.data.some((row) => row.id === clientProject.id), true);
    assert.equal(projects.data.some((row) => row.id === internalProject.id), true);
    const updatedProject = assertOk(
      await updateProjectCore(ctx, clientProject.id, {
        ...projectBody({ kind: "CLIENT", clientId: client.id, status: "ON_HOLD" }),
        version: clientProject.version,
      }),
      "updateProject",
    );
    assert.equal(updatedProject.status, "ON_HOLD");
    assert.equal(updatedProject.version, 2);

    // Roles: create, list and update.
    const jobRole = assertOk(
      await createJobRoleCore(ctx, roleBody()),
      "createJobRole",
    );
    assert.equal(jobRole.billRatePaise, 50000);
    const roles = await listJobRolesView(prisma, ctx.actor, {}, randomUUID());
    assert.equal(roles.data.some((row) => row.id === jobRole.id), true);
    const updatedRole = assertOk(
      await updateJobRoleCore(ctx, jobRole.id, {
        ...roleBody({ code: jobRole.code, name: "Senior Helper", billRatePaise: 65000 }),
        version: jobRole.version,
      }),
      "updateJobRole",
    );
    assert.equal(updatedRole.billRatePaise, 65000);
    assert.equal(updatedRole.version, 2);

    // Placements: assign, list and update.
    const placementEmployee = assertOk(
      await createPersonCore(ctx, personBody()),
      "create placement employee",
    );
    const placement = assertOk(
      await createPlacementCore(
        ctx,
        placementBody({
          employeeId: placementEmployee.id,
          projectId: clientProject.id,
          jobRoleId: updatedRole.id,
        }),
      ),
      "createPlacement",
    );
    const placements = await listPlacementsView(
      prisma,
      ctx.actor,
      { projectId: clientProject.id },
      randomUUID(),
    );
    assert.equal(placements.data.some((row) => row.id === placement.id), true);
    const updatedPlacement = assertOk(
      await updatePlacementCore(ctx, placement.id, {
        ...placementBody(
          {
            employeeId: placementEmployee.id,
            projectId: clientProject.id,
            jobRoleId: updatedRole.id,
          },
          { endDate: "2026-07-31", endReason: "Extended", costRatePaise: 47000 },
        ),
        version: placement.version,
      }),
      "updatePlacement",
    );
    assert.equal(updatedPlacement.endDate, "2026-07-31");
    assert.equal(updatedPlacement.version, 2);

    // Sign out invalidates the cookie token.
    assertOk(
      await webLogoutActionCore(prisma, token, {
        requestId: randomUUID(),
        ip: nextIp(),
      }),
      "logout",
    );
    assert.equal(await resolveWebSession(prisma, token), null);
  });
});

test("W01-02 each forbidden role sees denial", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const users = new Map<TestRole, TestUser>();
    const loggedIn = new Map<TestRole, LoggedIn>();
    for (const role of ROLES) {
      const user = await createUser(prisma, orgId, role);
      users.set(role, user);
      loggedIn.set(role, await loginAs(prisma, user));
    }
    const admin = loggedIn.get("ADMIN")!;

    const suffix = randomUUID().slice(0, 8);
    const client = assertOk(
      await createClientCore(admin.ctx, clientBody()),
      "seed client",
    );
    const project = assertOk(
      await createProjectCore(
        admin.ctx,
        projectBody({ kind: "CLIENT", clientId: client.id }),
      ),
      "seed project",
    );
    const role = assertOk(
      await createJobRoleCore(admin.ctx, roleBody()),
      "seed role",
    );
    const employee = assertOk(
      await createPersonCore(admin.ctx, personBody({ email: `w01-emp-${suffix}@example.test` })),
      "seed employee",
    );

    const allowedByAction = {
      updateOrganization: ["SUPER_ADMIN", "ADMIN"],
      listPeople: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"],
      getPerson: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"],
      createPerson: ["SUPER_ADMIN", "ADMIN"],
      updatePerson: ["SUPER_ADMIN", "ADMIN"],
      archivePerson: ["SUPER_ADMIN", "ADMIN"],
      deletePerson: ["SUPER_ADMIN", "ADMIN"],
      previewImport: ["SUPER_ADMIN", "ADMIN"],
      commitImport: ["SUPER_ADMIN", "ADMIN"],
      listClients: ["SUPER_ADMIN", "ADMIN", "VIEWER"],
      createClient: ["SUPER_ADMIN", "ADMIN"],
      updateClient: ["SUPER_ADMIN", "ADMIN"],
      listProjects: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"],
      createProject: ["SUPER_ADMIN", "ADMIN"],
      updateProject: ["SUPER_ADMIN", "ADMIN"],
      listJobRoles: ["SUPER_ADMIN", "ADMIN"],
      createJobRole: ["SUPER_ADMIN", "ADMIN"],
      updateJobRole: ["SUPER_ADMIN", "ADMIN"],
      listPlacements: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR"],
      createPlacement: ["SUPER_ADMIN", "ADMIN"],
      updatePlacement: ["SUPER_ADMIN", "ADMIN"],
    } as const;
    type ActionName = keyof typeof allowedByAction;

    const callAction = async (
      action: ActionName,
      ctx: ActionContext,
    ): Promise<{ ok: boolean; error?: { code?: string } }> => {
      switch (action) {
        case "updateOrganization":
          return updateOrganizationCore(ctx, { name: "Denied Org", version: 1 });
        case "listPeople":
          return listPeopleView(prisma, ctx.actor, {}, ctx.requestId).then(
            (data) => ({ ok: true }),
            (error: unknown) =>
              error instanceof DomainError
                ? { ok: false, error: { code: error.code } }
                : { ok: false, error: { code: "INTERNAL_ERROR" } },
          );
        case "getPerson":
          return getPersonView(
            prisma,
            ctx.actor,
            employee.id,
            ctx.requestId,
          ).then(
            () => ({ ok: true }),
            (error: unknown) =>
              error instanceof DomainError
                ? { ok: false, error: { code: error.code } }
                : { ok: false, error: { code: "INTERNAL_ERROR" } },
          );
        case "createPerson":
          return createPersonCore(ctx, personBody());
        case "updatePerson":
          return updatePersonCore(ctx, employee.id, {
            fullName: "Denied Update",
            version: employee.version,
          });
        case "archivePerson":
          return archivePersonCore(ctx, employee.id, {
            reason: "Denied archive",
            version: employee.version,
          });
        case "deletePerson":
          return deleteTestPersonCore(ctx, employee.id);
        case "previewImport":
          return uploadImportActionCore(ctx, {
            fileName: "denied.csv",
            contentType: CSV_TYPE,
            bytes: csvBuffer([IMPORT_HEADER, ["Denied", "EMPLOYEE", "denied@example.test", uniqueMobile(), "2026-02-01", "", "", "", "", ""]]),
          });
        case "commitImport":
          return commitImportActionCore(ctx, randomUUID());
        case "listClients":
          return listClientsView(prisma, ctx.actor, {}, ctx.requestId).then(
            () => ({ ok: true }),
            (error: unknown) =>
              error instanceof DomainError
                ? { ok: false, error: { code: error.code } }
                : { ok: false, error: { code: "INTERNAL_ERROR" } },
          );
        case "createClient":
          return createClientCore(ctx, clientBody());
        case "updateClient":
          return updateClientCore(ctx, client.id, {
            ...clientBody({ name: `${client.name} Denied` }),
            version: client.version,
          });
        case "listProjects":
          return listProjectsView(prisma, ctx.actor, {}, ctx.requestId).then(
            () => ({ ok: true }),
            (error: unknown) =>
              error instanceof DomainError
                ? { ok: false, error: { code: error.code } }
                : { ok: false, error: { code: "INTERNAL_ERROR" } },
          );
        case "createProject":
          return createProjectCore(ctx, projectBody({ kind: "INTERNAL" }));
        case "updateProject":
          return updateProjectCore(ctx, project.id, {
            ...projectBody({ kind: "CLIENT", clientId: client.id }),
            version: project.version,
          });
        case "listJobRoles":
          return listJobRolesView(prisma, ctx.actor, {}, ctx.requestId).then(
            () => ({ ok: true }),
            (error: unknown) =>
              error instanceof DomainError
                ? { ok: false, error: { code: error.code } }
                : { ok: false, error: { code: "INTERNAL_ERROR" } },
          );
        case "createJobRole":
          return createJobRoleCore(ctx, roleBody());
        case "updateJobRole":
          return updateJobRoleCore(ctx, role.id, {
            ...roleBody({ code: role.code, name: "Denied Role" }),
            version: role.version,
          });
        case "listPlacements":
          return listPlacementsView(prisma, ctx.actor, {}, ctx.requestId).then(
            () => ({ ok: true }),
            (error: unknown) =>
              error instanceof DomainError
                ? { ok: false, error: { code: error.code } }
                : { ok: false, error: { code: "INTERNAL_ERROR" } },
          );
        case "createPlacement":
          return createPlacementCore(
            ctx,
            placementBody({
              employeeId: employee.id,
              projectId: project.id,
              jobRoleId: role.id,
            }),
          );
        case "updatePlacement":
          return updatePlacementCore(ctx, randomUUID(), {
            ...placementBody({
              employeeId: employee.id,
              projectId: project.id,
              jobRoleId: role.id,
            }),
            version: 1,
          });
      }
    };

    const actions = Object.keys(allowedByAction) as ActionName[];
    for (const action of actions) {
      for (const role of ROLES) {
        if ((allowedByAction[action] as readonly string[]).includes(role)) {
          continue;
        }
        const result = await callAction(action, loggedIn.get(role)!.ctx);
        assert.equal(
          result.ok,
          false,
          `${role} should be denied ${action}`,
        );
        assert.equal(
          result.error?.code,
          "FORBIDDEN",
          `${role} ${action} should return FORBIDDEN, got ${JSON.stringify(result.error)}`,
        );
      }
    }

    // Accepted roles are not denied by the authorization gate.
    for (const role of allowedByAction.listPeople) {
      const result = await callAction(
        "listPeople",
        loggedIn.get(role as TestRole)!.ctx,
      );
      assert.equal(result.ok, true, `${role} should list people`);
    }

    // Unauthenticated token resolves to no actor.
    assert.equal(await resolveWebSession(prisma, "not-a-token"), null);
  });
});

test("W01-03 no money arithmetic outside rules.ts (search output attached)", () => {
  const files = new Set<string>();
  const addFile = (filePath: string) => files.add(filePath);
  const walk = (target: string) => {
    if (!existsSync(target)) return;
    const info = statSync(target);
    if (info.isFile()) {
      if (target.endsWith(".ts") || target.endsWith(".tsx")) addFile(target);
      return;
    }
    for (const entry of readdirSync(target)) {
      walk(path.join(target, entry));
    }
  };
  for (const target of [
    "src/app/actions",
    "src/app/(app)",
    "src/app/login",
    "src/components/web",
    "src/components/LoginForm.tsx",
    "src/server/web",
  ]) {
    walk(path.join(root, target));
  }

  const moneyArithmetic =
    /(?:\b[A-Za-z_$][\w$]*(?:Paise|Amount|Rate|Money|Price|Cost|Bill)[\w$]*\s*[+\-*/%]|[+\-*/%]\s*[A-Za-z_$][\w$]*(?:Paise|Amount|Rate|Money|Price|Cost|Bill)[\w$]*)/gi;
  const forbiddenFloatOrRounding = /\b(?:parseFloat|toFixed)\b|\bMath\.(?:round|floor|ceil|trunc)\b/g;
  const forbiddenPrisma = /\b(?:PrismaClient|TargetPrismaClient|getTargetPrisma|DbClient|@\/lib\/prisma|generated\/prisma)/g;
  const violations: string[] = [];
  const prismaViolations: string[] = [];
  for (const file of [...files].sort()) {
    const relative = path.relative(root, file);
    const content = readFileSync(file, "utf8");
    for (const [label, pattern] of [
      ["money arithmetic", moneyArithmetic],
      ["floating point/rounding", forbiddenFloatOrRounding],
    ] as const) {
      for (const match of content.matchAll(pattern)) {
        violations.push(`${relative}: ${label}: ${match[0]}`);
      }
    }
    if (
      relative.startsWith("src/components/") ||
      relative === "src/components/LoginForm.tsx"
    ) {
      for (const match of content.matchAll(forbiddenPrisma)) {
        prismaViolations.push(`${relative}: Prisma in component: ${match[0]}`);
      }
    }
  }
  assert.deepEqual(violations, [], violations.join("\n"));
  assert.deepEqual(prismaViolations, [], prismaViolations.join("\n"));

  // Rules helpers are the only place money conversion and formatting live.
  const rules = readFileSync(
    path.join(root, "src/server/domain/policy/rules.ts"),
    "utf8",
  );
  assert.equal(rules.includes("export function rupeesToPaise"), true);
  assert.equal(rules.includes("export function formatPaiseInr"), true);

  // The replaced legacy routes and legacy calculators are gone.
  for (const removed of [
    "src/app/api/clients/route.ts",
    "src/app/api/projects/route.ts",
    "src/app/api/roles/route.ts",
    "src/app/api/assignments/route.ts",
    "src/app/api/users/route.ts",
    "src/app/api/employees/route.ts",
    "src/app/api/auth/[...nextauth]/route.ts",
    "src/app/dashboard/clients/page.tsx",
    "src/app/dashboard/projects/page.tsx",
    "src/app/dashboard/roles/page.tsx",
    "src/app/dashboard/assignments/page.tsx",
    "src/app/dashboard/super-admin/employees/page.tsx",
    "src/features/clients/service.ts",
    "src/features/projects/service.ts",
    "src/features/roles/service.ts",
    "src/features/users/service.ts",
    "src/features/employees/service.ts",
  ]) {
    assert.equal(existsSync(path.join(root, removed)), false, `${removed} still exists`);
  }

  // Every W01 screen has its page and shared state components.
  for (const page of [
    "src/app/login/page.tsx",
    "src/app/(app)/settings/page.tsx",
    "src/app/(app)/people/page.tsx",
    "src/app/(app)/people/new/page.tsx",
    "src/app/(app)/people/[id]/page.tsx",
    "src/app/(app)/people/import/page.tsx",
    "src/app/(app)/clients/page.tsx",
    "src/app/(app)/clients/new/page.tsx",
    "src/app/(app)/projects/page.tsx",
    "src/app/(app)/projects/new/page.tsx",
    "src/app/(app)/roles/page.tsx",
    "src/app/(app)/placements/page.tsx",
  ]) {
    assert.equal(existsSync(path.join(root, page)), true, `${page} is missing`);
  }
  assert.equal(
    existsSync(path.join(root, "src/app/(app)/loading.tsx")),
    true,
    "loading state is missing",
  );
  assert.equal(
    existsSync(path.join(root, "src/app/(app)/error.tsx")),
    true,
    "error state is missing",
  );

  // Keep the TypeScript types referenced so unused imports fail fast.
  assert.equal(typeof XLSX_TYPE, "string");
  void usersUnusedGuard;
});

const usersUnusedGuard = true;
