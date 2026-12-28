import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, randomInt, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import test, { after, before } from "node:test";

import bcrypt from "bcryptjs";
import writeXlsxFile, { type Row as XlsxRow } from "write-excel-file/node";

import { POST as createUpload } from "../src/app/api/mobile/v1/files/upload-url/route";
import { POST as finalizeUpload } from "../src/app/api/mobile/v1/files/[id]/finalize/route";
import { POST as login } from "../src/app/api/mobile/v1/auth/login/route";
import { POST as previewImportRoute } from "../src/app/api/mobile/v1/people/import/preview/route";
import { POST as commitImportRoute } from "../src/app/api/mobile/v1/people/import/[batchId]/commit/route";
import { createTargetPrisma } from "../src/server/platform/db";
import { decryptPii } from "../src/server/platform/piiCrypto";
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
const BUCKET = "t23-private-bucket";
const XLSX_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const CSV_TYPE = "text/csv";

process.env.AUTH_SECRET ??= "t23-test-secret-0123456789abcdef";
process.env.PII_ENCRYPTION_KEY ??= Buffer.alloc(32, 9).toString("base64");

const ROLES = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "EMPLOYEE",
  "VIEWER",
] as const;
type TestRole = (typeof ROLES)[number];
const FORBIDDEN_ROLES: readonly TestRole[] = [
  "SUPERVISOR",
  "EMPLOYEE",
  "VIEWER",
];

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
  process.env.FILE_STORAGE_ACCESS_KEY_ID = "t23-access-key";
  process.env.FILE_STORAGE_SECRET_ACCESS_KEY = "t23-secret-key";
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
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T23 tests",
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
  const name = `erp_t23_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
      data: { id: orgId, name: `T23 Organization ${orgId}` },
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
  const email = `t23-${id}@example.test`;
  await prisma.user_account.create({
    data: {
      id,
      org_id: orgId,
      role,
      full_name: `T23 ${role}`,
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
  return { id, email, password, role };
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
      previewImport: success("/people/import/preview", "post"),
      commitImport: success("/people/import/{batchId}/commit", "post"),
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
    "x-forwarded-for": "203.0.113.73",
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

type ApiError = {
  code?: string;
  message?: string;
  fields?: Array<{ path: string; code: string; message: string }>;
  details?: Record<string, unknown>;
};

type ApiResult = {
  response: Response;
  body: {
    data?: unknown;
    requestId?: string;
    error?: ApiError;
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

type ImportRowResult = {
  rowNo: number;
  action: "CREATE" | "UPDATE" | "SKIP" | "ERROR";
  errors?: Array<{ path: string; code: string; message: string }>;
};

type ImportPreview = {
  batchId: string;
  rows: ImportRowResult[];
  createCount: number;
  updateCount: number;
  skipCount: number;
};

type UploadBody = {
  data: { fileId: string; uploadUrl: string; expiresAt: string };
};

async function uploadReadyFile(
  token: string,
  bytes: Buffer,
  options: {
    kind?: "RECEIPT" | "IMPORT" | "LOGO";
    fileName?: string;
    contentType?: string;
  } = {},
): Promise<string> {
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const kind = options.kind ?? "IMPORT";
  const contentType = options.contentType ?? CSV_TYPE;
  const created = await invoke(
    createUpload as Handler,
    makeRequest("POST", "/files/upload-url", {
      token,
      idempotencyKey: randomUUID(),
      body: {
        kind,
        fileName: options.fileName ?? "people.csv",
        contentType,
        sizeBytes: bytes.length,
      },
    }),
  );
  assert.equal(created.response.status, 200, JSON.stringify(created.body));
  const upload = (created.body as UploadBody).data;
  const put = await fetch(upload.uploadUrl, {
    method: "PUT",
    headers: { "content-type": contentType },
    body: new Uint8Array(bytes),
  });
  assert.equal(put.status, 200, `upload PUT failed: ${put.status}`);
  const finalized = await invoke(
    finalizeUpload as Handler,
    makeRequest("POST", `/files/${upload.fileId}/finalize`, {
      token,
      idempotencyKey: randomUUID(),
      body: { sha256 },
    }),
    { id: upload.fileId },
  );
  assert.equal(finalized.response.status, 200, JSON.stringify(finalized.body));
  return upload.fileId;
}

async function createPendingImportFile(
  token: string,
  bytes: Buffer,
): Promise<string> {
  const created = await invoke(
    createUpload as Handler,
    makeRequest("POST", "/files/upload-url", {
      token,
      idempotencyKey: randomUUID(),
      body: {
        kind: "IMPORT",
        fileName: "pending.csv",
        contentType: CSV_TYPE,
        sizeBytes: bytes.length,
      },
    }),
  );
  assert.equal(created.response.status, 200, JSON.stringify(created.body));
  return (created.body as UploadBody).data.fileId;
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

const HEADER = [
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

function uniqueMobile(): string {
  return `9${randomInt(0, 1_000_000_000).toString().padStart(9, "0")}`;
}

type SeedPersonInput = {
  full_name: string;
  role: string;
  email: string;
  mobile: string;
  joined_on: string;
  address?: string;
  version?: number;
};

async function seedPerson(
  prisma: TestPrisma,
  orgId: string,
  input: SeedPersonInput,
): Promise<string> {
  const id = randomUUID();
  await prisma.user_account.create({
    data: {
      id,
      org_id: orgId,
      role: input.role,
      full_name: input.full_name,
      email: input.email,
      mobile: input.mobile,
      status: "ACTIVE",
      joined_on: new Date(`${input.joined_on}T00:00:00.000Z`),
      address: input.address ?? null,
      version: input.version ?? 1,
    },
  });
  return id;
}

async function seedReadyImportFile(
  prisma: TestPrisma,
  orgId: string,
  input: {
    contentType: string;
    sizeBytes: bigint;
    kind?: string;
    status?: string;
    userId: string;
  },
): Promise<string> {
  const id = randomUUID();
  await prisma.file_object.create({
    data: {
      id,
      org_id: orgId,
      kind: input.kind ?? "IMPORT",
      storage_key: `${orgId}/${id}`,
      file_name: "seeded.csv",
      content_type: input.contentType,
      size_bytes: input.sizeBytes,
      status: input.status ?? "READY",
      uploaded_by: input.userId,
    },
  });
  return id;
}

async function previewImportCall(
  token: string,
  body: unknown,
  idempotencyKey: string | null = randomUUID(),
) {
  return invoke(
    previewImportRoute as Handler,
    makeRequest("POST", "/people/import/preview", {
      token,
      body,
      idempotencyKey: idempotencyKey ?? undefined,
    }),
  );
}

async function commitImportCall(
  token: string,
  batchId: string,
  idempotencyKey: string | null = randomUUID(),
) {
  return invoke(
    commitImportRoute as Handler,
    makeRequest("POST", `/people/import/${batchId}/commit`, {
      token,
      idempotencyKey: idempotencyKey ?? undefined,
    }),
    { batchId },
  );
}

test("T23-01 previewImport preview changes nothing", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const { users, tokens } = await seedRoleTokens(prisma, orgId);
    const admin = users.get("ADMIN")!;
    const token = tokens.get("ADMIN")!;

    const updatePerson = await seedPerson(prisma, orgId, {
      full_name: "Existing Update",
      role: "EMPLOYEE",
      email: "preview-update@example.test",
      mobile: "9123456789",
      joined_on: "2026-01-15",
      address: "Old Address",
    });
    const skipPerson = await seedPerson(prisma, orgId, {
      full_name: "Existing Skip",
      role: "EMPLOYEE",
      email: "preview-skip@example.test",
      mobile: "9123456790",
      joined_on: "2026-01-20",
    });

    const bytes = csvBuffer([
      HEADER,
      [
        "New Preview Person",
        "EMPLOYEE",
        "preview-create@example.test",
        uniqueMobile(),
        "2026-02-01",
        "Bank Holder",
        "123456789012",
        "HDFC0001234",
        "234567890123",
        "1 New Road",
      ],
      [
        "Updated Preview Name",
        "SUPERVISOR",
        "preview-update@example.test",
        "9123456789",
        "2026-01-15",
        "",
        "",
        "",
        "",
        "",
      ],
      [
        "Existing Skip",
        "EMPLOYEE",
        "preview-skip@example.test",
        "9123456790",
        "2026-01-20",
        "",
        "",
        "",
        "",
        "",
      ],
      [
        "Bad Preview Row",
        "EMPLOYEE",
        "not-an-email",
        "",
        "2026-02-01",
        "",
        "",
        "",
        "",
        "",
      ],
    ]);
    const fileId = await uploadReadyFile(token, bytes);

    const peopleBefore = await prisma.user_account.count({
      where: { org_id: orgId },
    });
    const key = randomUUID();
    const preview = await previewImportCall(token, { fileId }, key);
    assert.equal(preview.response.status, 200, JSON.stringify(preview.body));
    assertValid(validators.success.previewImport, preview.body, "previewImport");
    const data = preview.body.data as ImportPreview;
    assert.equal(data.rows.length, 4);
    assert.deepEqual(
      data.rows.map((row) => row.action),
      ["CREATE", "UPDATE", "SKIP", "ERROR"],
    );
    assert.deepEqual(
      data.rows.map((row) => row.rowNo),
      [2, 3, 4, 5],
    );
    assert.equal(data.createCount, 1);
    assert.equal(data.updateCount, 1);
    assert.equal(data.skipCount, 1);
    assert.ok(
      data.rows[3]?.errors?.some((error) => error.path === "email"),
      "invalid row reports a field error",
    );

    assert.equal(
      await prisma.user_account.count({ where: { org_id: orgId } }),
      peopleBefore,
      "preview must not create people",
    );
    const updatedRow = await prisma.user_account.findUniqueOrThrow({
      where: { id: updatePerson },
    });
    const skippedRow = await prisma.user_account.findUniqueOrThrow({
      where: { id: skipPerson },
    });
    assert.equal(updatedRow.full_name, "Existing Update");
    assert.equal(updatedRow.role, "EMPLOYEE");
    assert.equal(updatedRow.version, 1);
    assert.equal(skippedRow.full_name, "Existing Skip");
    assert.equal(skippedRow.version, 1);

    const batch = await prisma.import_batch.findUniqueOrThrow({
      where: { id: data.batchId },
      include: { import_row: { orderBy: { row_no: "asc" } } },
    });
    assert.equal(batch.org_id, orgId);
    assert.equal(batch.file_id, fileId);
    assert.equal(batch.status, "PREVIEWED");
    assert.equal(batch.created_by, admin.id);
    assert.equal(batch.import_row.length, 4);
    const createEncrypted = Buffer.from(batch.import_row[0]!.data_enc);
    assert.equal(
      createEncrypted.includes(Buffer.from("New Preview Person", "utf8")),
      false,
      "row payload is encrypted at rest",
    );
    const decrypted = JSON.parse(
      decryptPii(batch.import_row[0]!.data_enc),
    ) as { input?: { fullName?: string } };
    assert.equal(decrypted.input?.fullName, "New Preview Person");
    assert.deepEqual(
      batch.import_row.map((row) => row.outcome),
      ["CREATE", "UPDATE", "SKIP", "ERROR"],
    );

    const allowAudit = await prisma.security_audit_log.findFirst({
      where: {
        org_id: orgId,
        action: "import.previewImport",
        result: "ALLOW",
        entity_id: data.batchId,
      },
    });
    assert.ok(allowAudit, "previewImport is audited");
    const auditText = JSON.stringify(allowAudit.metadata);
    assert.equal(auditText.includes("New Preview Person"), false);
    assert.equal(auditText.includes("preview-create@example.test"), false);

    const batchCount = await prisma.import_batch.count({
      where: { org_id: orgId },
    });
    const replay = await previewImportCall(token, { fileId }, key);
    assert.equal(replay.response.status, 200, JSON.stringify(replay.body));
    assert.deepEqual(replay.body, preview.body, "same key replays same response");
    assert.equal(
      await prisma.import_batch.count({ where: { org_id: orgId } }),
      batchCount,
      "idempotent replay creates no extra batch",
    );
    assert.equal(
      await prisma.security_audit_log.count({
        where: {
          org_id: orgId,
          action: "import.previewImport",
          result: "ALLOW",
        },
      }),
      1,
    );

    const conflict = await previewImportCall(
      token,
      { fileId: randomUUID() },
      key,
    );
    assert.equal(conflict.response.status, 409);
    assert.equal(conflict.body.error?.code, "IDEMPOTENCY_CONFLICT");
    assertValid(validators.error, conflict.body, "preview idempotency conflict");
  });
});

test("T23-02 commitImport double commit imports once", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const { users, tokens } = await seedRoleTokens(prisma, orgId);
    const token = tokens.get("ADMIN")!;

    const updatePerson = await seedPerson(prisma, orgId, {
      full_name: "Commit Existing Update",
      role: "EMPLOYEE",
      email: "commit-update@example.test",
      mobile: "9234567890",
      joined_on: "2026-01-15",
      address: "Old Address",
    });
    const skipPerson = await seedPerson(prisma, orgId, {
      full_name: "Commit Existing Skip",
      role: "EMPLOYEE",
      email: "commit-skip@example.test",
      mobile: "9234567891",
      joined_on: "2026-01-20",
    });

    const bytes = csvBuffer([
      HEADER,
      [
        "Commit New Person",
        "EMPLOYEE",
        "commit-create@example.test",
        "9876501234",
        "2026-02-01",
        "Bank Holder",
        "123456789012",
        "HDFC0001234",
        "234567890123",
        "1 New Road",
      ],
      [
        "Commit Updated Name",
        "SUPERVISOR",
        "commit-update@example.test",
        "9234567890",
        "2026-01-15",
        "",
        "",
        "",
        "",
        "",
      ],
      [
        "Commit Existing Skip",
        "EMPLOYEE",
        "commit-skip@example.test",
        "9234567891",
        "2026-01-20",
        "",
        "",
        "",
        "",
        "",
      ],
      [
        "Commit Bad Row",
        "EMPLOYEE",
        "bad-commit-email",
        "",
        "2026-02-01",
        "",
        "",
        "",
        "",
        "",
      ],
    ]);
    const fileId = await uploadReadyFile(token, bytes);
    const preview = await previewImportCall(token, { fileId });
    assert.equal(preview.response.status, 200, JSON.stringify(preview.body));
    const previewData = preview.body.data as ImportPreview;
    const batchId = previewData.batchId;
    assert.equal(previewData.createCount, 1);
    assert.equal(previewData.updateCount, 1);
    assert.equal(previewData.skipCount, 1);

    const peopleBefore = await prisma.user_account.count({
      where: { org_id: orgId },
    });
    const key = randomUUID();
    const committed = await commitImportCall(token, batchId, key);
    assert.equal(committed.response.status, 200, JSON.stringify(committed.body));
    assertValid(validators.success.commitImport, committed.body, "commitImport");
    const committedData = committed.body.data as ImportPreview;
    assert.equal(committedData.batchId, batchId);
    assert.deepEqual(
      committedData.rows.map((row) => row.action),
      ["CREATE", "UPDATE", "SKIP", "ERROR"],
    );
    assert.equal(committedData.createCount, 1);
    assert.equal(committedData.updateCount, 1);
    assert.equal(committedData.skipCount, 1);

    assert.equal(
      await prisma.user_account.count({ where: { org_id: orgId } }),
      peopleBefore + 1,
    );
    const created = await prisma.user_account.findFirstOrThrow({
      where: { org_id: orgId, email: "commit-create@example.test" },
    });
    assert.equal(created.full_name, "Commit New Person");
    assert.equal(created.role, "EMPLOYEE");
    assert.equal(created.mobile, "9876501234");
    assert.equal(created.joined_on?.toISOString().slice(0, 10), "2026-02-01");
    assert.equal(created.bank_last4, "9012");
    assert.equal(created.id_last4, "0123");
    assert.equal(
      decryptPii(created.bank_account_no_enc!),
      "123456789012",
    );
    assert.equal(
      decryptPii(created.id_number_enc!),
      "234567890123",
    );
    const scopeRows = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*)::bigint AS count
      FROM user_scope
      WHERE user_id = ${created.id}::uuid
        AND scope_type = 'ORG'
        AND scope_id IS NULL
    `;
    assert.equal(Number(scopeRows[0]?.count ?? 0), 1, "created person gets an ORG scope");
    assert.ok(
      (await prisma.password_reset_token.count({
        where: { user_id: created.id },
      })) >= 1,
      "created person gets an invite token",
    );

    const updated = await prisma.user_account.findUniqueOrThrow({
      where: { id: updatePerson },
    });
    assert.equal(updated.full_name, "Commit Updated Name");
    assert.equal(updated.role, "SUPERVISOR");
    assert.equal(updated.version, 2);
    const skipped = await prisma.user_account.findUniqueOrThrow({
      where: { id: skipPerson },
    });
    assert.equal(skipped.full_name, "Commit Existing Skip");
    assert.equal(skipped.version, 1);
    assert.equal(
      await prisma.user_account.count({
        where: { org_id: orgId, full_name: "Commit Bad Row" },
      }),
      0,
    );

    const batch = await prisma.import_batch.findUniqueOrThrow({
      where: { id: batchId },
    });
    assert.equal(batch.status, "COMMITTED");
    const audit = await prisma.security_audit_log.findFirst({
      where: {
        org_id: orgId,
        action: "import.commitImport",
        result: "ALLOW",
        entity_id: batchId,
      },
    });
    assert.ok(audit, "commitImport is audited");
    const auditText = JSON.stringify(audit.metadata);
    assert.equal(auditText.includes("commit-create@example.test"), false);
    assert.equal(auditText.includes("Commit New Person"), false);
    assert.equal(
      (audit.metadata as Record<string, unknown> | null)?.actorId,
      undefined,
    );

    const countAfterFirstCommit = await prisma.user_account.count({
      where: { org_id: orgId },
    });
    const auditCountAfterFirst = await prisma.security_audit_log.count({
      where: {
        org_id: orgId,
        action: "import.commitImport",
        result: "ALLOW",
      },
    });

    const replaySameKey = await commitImportCall(token, batchId, key);
    assert.equal(replaySameKey.response.status, 200);
    assert.deepEqual(
      replaySameKey.body,
      committed.body,
      "same key replays the stored commit response",
    );
    assert.equal(
      await prisma.user_account.count({ where: { org_id: orgId } }),
      countAfterFirstCommit,
      "replay creates no duplicate people",
    );
    assert.equal(
      await prisma.security_audit_log.count({
        where: {
          org_id: orgId,
          action: "import.commitImport",
          result: "ALLOW",
        },
      }),
      auditCountAfterFirst,
    );

    const replayNewKey = await commitImportCall(token, batchId, randomUUID());
    assert.equal(replayNewKey.response.status, 200, JSON.stringify(replayNewKey.body));
    assertValid(
      validators.success.commitImport,
      replayNewKey.body,
      "commit replay new key",
    );
    const replayData = replayNewKey.body.data as ImportPreview;
    assert.equal(replayData.batchId, batchId);
    assert.equal(replayData.createCount, 1);
    assert.equal(replayData.updateCount, 1);
    assert.equal(replayData.skipCount, 1);
    assert.deepEqual(replayData.rows, committedData.rows);
    assert.equal(
      await prisma.user_account.count({ where: { org_id: orgId } }),
      countAfterFirstCommit,
      "second commit of the same batch writes no extra people",
    );
    assert.equal(
      await prisma.user_account.count({
        where: { org_id: orgId, email: "commit-create@example.test" },
      }),
      1,
    );
    assert.equal(
      (await prisma.import_batch.findUniqueOrThrow({ where: { id: batchId } }))
        .status,
      "COMMITTED",
    );
    assert.ok(users.get("ADMIN"));
  });
});

test("T23-03 formula cells are neutralised", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const { tokens } = await seedRoleTokens(prisma, orgId);
    const token = tokens.get("ADMIN")!;

    const dangerousNames = [
      '=HYPERLINK("http://evil.test","Click")',
      "+cmd|' /C calc'!A0",
      "-2+3",
      "@SUM(1,2)",
    ];
    const csvRows = [
      ["full name", "role", "email", "mobile", "joining date", "address"],
      ...dangerousNames.map((name, index) => [
        name,
        "EMPLOYEE",
        `csv-formula-${index}@example.test`,
        `98765000${String(index).padStart(2, "0")}`,
        "2026-03-01",
        index === 0 ? "+cmd|' /C calc'!A0" : "Safe Road",
      ]),
    ];
    const csvFileId = await uploadReadyFile(token, csvBuffer(csvRows));
    const csvPreview = await previewImportCall(token, { fileId: csvFileId });
    assert.equal(
      csvPreview.response.status,
      200,
      JSON.stringify(csvPreview.body),
    );
    const csvData = csvPreview.body.data as ImportPreview;
    assert.equal(csvData.createCount, 4);
    const csvCommit = await commitImportCall(token, csvData.batchId);
    assert.equal(
      csvCommit.response.status,
      200,
      JSON.stringify(csvCommit.body),
    );

    for (let index = 0; index < dangerousNames.length; index += 1) {
      const person = await prisma.user_account.findFirstOrThrow({
        where: { org_id: orgId, email: `csv-formula-${index}@example.test` },
      });
      assert.equal(
        person.full_name,
        `'${dangerousNames[index]}`,
        "CSV formula text is stored as an inert apostrophe-prefixed string",
      );
      assert.equal(person.full_name.startsWith("'"), true);
    }
    const firstFormulaPerson = await prisma.user_account.findFirstOrThrow({
      where: { org_id: orgId, email: "csv-formula-0@example.test" },
    });
    assert.equal(
      firstFormulaPerson.address,
      "'+cmd|' /C calc'!A0",
      "address formula text is neutralised",
    );

    const xlsxRows: XlsxRow[] = [
      ["full name", "role", "email", "mobile", "joining date", "address"],
      [
        { value: "=1+1", type: String, formula: "1+1" },
        "EMPLOYEE",
        "xlsx-formula@example.test",
        "9876500099",
        "2026-03-01",
        "@SUM(1,2)",
      ],
    ];
    const xlsxBytes = await writeXlsxFile(xlsxRows, {
      sheet: "People",
    }).toBuffer();
    const xlsxFileId = await uploadReadyFile(token, xlsxBytes, {
      fileName: "people.xlsx",
      contentType: XLSX_TYPE,
    });
    const xlsxPreview = await previewImportCall(token, { fileId: xlsxFileId });
    assert.equal(
      xlsxPreview.response.status,
      200,
      JSON.stringify(xlsxPreview.body),
    );
    const xlsxData = xlsxPreview.body.data as ImportPreview;
    assert.equal(xlsxData.createCount, 1);
    const xlsxCommit = await commitImportCall(token, xlsxData.batchId);
    assert.equal(
      xlsxCommit.response.status,
      200,
      JSON.stringify(xlsxCommit.body),
    );

    const xlsxPerson = await prisma.user_account.findFirstOrThrow({
      where: { org_id: orgId, email: "xlsx-formula@example.test" },
    });
    assert.equal(xlsxPerson.full_name, "'=1+1");
    assert.equal(xlsxPerson.address, "'@SUM(1,2)");
    assert.equal(
      JSON.stringify(csvCommit.body).includes('"=HYPERLINK'),
      false,
      "formula text is not echoed in response",
    );
    assert.equal(
      JSON.stringify(xlsxCommit.body).includes("=1+1"),
      false,
      "xlsx formula text is not echoed in response",
    );
  });
});

test("T23-04 previewImport rejects forbidden roles, invalid input and limits", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const { users, tokens } = await seedRoleTokens(prisma, orgId);
    const admin = users.get("ADMIN")!;
    const adminToken = tokens.get("ADMIN")!;

    const validBytes = csvBuffer([
      ["full name", "role", "email", "mobile", "joining date"],
      ["Preview Valid", "EMPLOYEE", "preview-valid@example.test", uniqueMobile(), "2026-04-01"],
    ]);
    const validFileId = await uploadReadyFile(adminToken, validBytes);

    for (const role of FORBIDDEN_ROLES) {
      const denied = await previewImportCall(tokens.get(role)!, {
        fileId: validFileId,
      });
      assert.equal(denied.response.status, 403, role);
      assert.equal(denied.body.error?.code, "FORBIDDEN");
      assertValid(validators.error, denied.body, `preview forbidden ${role}`);
    }
    assert.equal(
      await prisma.import_batch.count({ where: { org_id: orgId } }),
      0,
      "forbidden roles create no batch",
    );

    const unauthenticated = await invoke(
      previewImportRoute as Handler,
      makeRequest("POST", "/people/import/preview", {
        body: { fileId: validFileId },
        idempotencyKey: randomUUID(),
      }),
    );
    assert.equal(unauthenticated.response.status, 401);
    assertValid(validators.error, unauthenticated.body, "preview unauth");

    const noKey = await previewImportCall(adminToken, { fileId: validFileId }, null);
    assert.equal(noKey.response.status, 400);
    assert.equal(noKey.body.error?.code, "VALIDATION_FAILED");
    assertValid(validators.error, noKey.body, "preview missing key");

    const missingFile = await previewImportCall(adminToken, {});
    assert.equal(missingFile.response.status, 400);
    assertValid(validators.error, missingFile.body, "preview missing fileId");

    const badUuid = await previewImportCall(adminToken, { fileId: "not-a-uuid" });
    assert.equal(badUuid.response.status, 400);
    assertValid(validators.error, badUuid.body, "preview bad fileId");

    const unknownFile = await previewImportCall(adminToken, {
      fileId: randomUUID(),
    });
    assert.equal(unknownFile.response.status, 404);
    assert.equal(unknownFile.body.error?.code, "NOT_FOUND");
    assertValid(validators.error, unknownFile.body, "preview unknown file");

    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T23 Other Org ${otherOrgId}` },
    });
    const otherAdmin = await createUser(prisma, otherOrgId, "ADMIN");
    const crossOrgFileId = await seedReadyImportFile(prisma, otherOrgId, {
      contentType: CSV_TYPE,
      sizeBytes: BigInt(validBytes.length),
      userId: otherAdmin.id,
    });
    const crossOrg = await previewImportCall(adminToken, {
      fileId: crossOrgFileId,
    });
    assert.equal(crossOrg.response.status, 404);
    assert.equal(crossOrg.body.error?.code, "NOT_FOUND");
    assertValid(validators.error, crossOrg.body, "preview cross-org file");

    const receiptBytes = Buffer.from("receipt");
    const receiptFileId = await uploadReadyFile(adminToken, receiptBytes, {
      kind: "RECEIPT",
      fileName: "receipt.png",
      contentType: "image/png",
    });
    const wrongKind = await previewImportCall(adminToken, {
      fileId: receiptFileId,
    });
    assert.equal(wrongKind.response.status, 400);
    assert.equal(wrongKind.body.error?.code, "VALIDATION_FAILED");
    assertValid(validators.error, wrongKind.body, "preview wrong kind");

    const pendingFileId = await createPendingImportFile(adminToken, validBytes);
    const pending = await previewImportCall(adminToken, {
      fileId: pendingFileId,
    });
    assert.equal(pending.response.status, 409);
    assert.equal(pending.body.error?.code, "CONFLICT");
    assertValid(validators.error, pending.body, "preview pending file");

    const unsupportedTypeId = await seedReadyImportFile(prisma, orgId, {
      contentType: "text/plain",
      sizeBytes: BigInt(10),
      userId: admin.id,
    });
    const unsupportedType = await previewImportCall(adminToken, {
      fileId: unsupportedTypeId,
    });
    assert.equal(unsupportedType.response.status, 400);
    assert.equal(unsupportedType.body.error?.code, "VALIDATION_FAILED");
    assertValid(validators.error, unsupportedType.body, "preview bad type");

    const oversizedId = await seedReadyImportFile(prisma, orgId, {
      contentType: CSV_TYPE,
      sizeBytes: BigInt(10 * 1024 * 1024 + 1),
      userId: admin.id,
    });
    const oversized = await previewImportCall(adminToken, {
      fileId: oversizedId,
    });
    assert.equal(oversized.response.status, 400);
    assert.equal(oversized.body.error?.code, "VALIDATION_FAILED");
    assertValid(validators.error, oversized.body, "preview oversized");

    const tooManyRows = [
      ["full name", "role", "email", "mobile", "joining date"],
      ...Array.from({ length: 1001 }, (_, index) => [
        `Limit Row ${index}`,
        "EMPLOYEE",
        `limit-${index}@example.test`,
        `9${String(index).padStart(9, "0")}`,
        "2026-04-01",
      ]),
    ];
    const tooManyFileId = await uploadReadyFile(
      adminToken,
      csvBuffer(tooManyRows),
    );
    const tooMany = await previewImportCall(adminToken, {
      fileId: tooManyFileId,
    });
    assert.equal(tooMany.response.status, 400);
    assert.equal(tooMany.body.error?.code, "VALIDATION_FAILED");
    assertValid(validators.error, tooMany.body, "preview row limit");

    const malformedCsvId = await uploadReadyFile(
      adminToken,
      Buffer.from('full name,email\n"Unclosed,row\n', "utf8"),
    );
    const malformedCsv = await previewImportCall(adminToken, {
      fileId: malformedCsvId,
    });
    assert.equal(malformedCsv.response.status, 400);
    assert.equal(malformedCsv.body.error?.code, "VALIDATION_FAILED");
    assertValid(validators.error, malformedCsv.body, "preview malformed csv");

    const malformedXlsxId = await uploadReadyFile(
      adminToken,
      Buffer.from("not an xlsx file", "utf8"),
      { fileName: "broken.xlsx", contentType: XLSX_TYPE },
    );
    const malformedXlsx = await previewImportCall(adminToken, {
      fileId: malformedXlsxId,
    });
    assert.equal(malformedXlsx.response.status, 400);
    assert.equal(malformedXlsx.body.error?.code, "VALIDATION_FAILED");
    assertValid(validators.error, malformedXlsx.body, "preview malformed xlsx");

    const headerlessId = await uploadReadyFile(
      adminToken,
      Buffer.from("alpha,beta\none,two\n", "utf8"),
    );
    const headerless = await previewImportCall(adminToken, {
      fileId: headerlessId,
    });
    assert.equal(headerless.response.status, 400);
    assert.equal(headerless.body.error?.code, "VALIDATION_FAILED");
    assertValid(validators.error, headerless.body, "preview headerless");

    const superToken = tokens.get("SUPER_ADMIN")!;
    const sharedKey = randomUUID();
    const superSuccess = await previewImportCall(
      superToken,
      { fileId: validFileId },
      sharedKey,
    );
    assert.equal(
      superSuccess.response.status,
      200,
      JSON.stringify(superSuccess.body),
    );
    assertValid(
      validators.success.previewImport,
      superSuccess.body,
      "previewImport super admin",
    );
    const conflict = await previewImportCall(
      superToken,
      { fileId: randomUUID() },
      sharedKey,
    );
    assert.equal(conflict.response.status, 409);
    assert.equal(conflict.body.error?.code, "IDEMPOTENCY_CONFLICT");
    assertValid(validators.error, conflict.body, "preview conflict");

    const denyAudits = await prisma.security_audit_log.count({
      where: {
        org_id: orgId,
        action: "import.previewImport",
        result: "DENY",
      },
    });
    assert.ok(denyAudits >= 1, "preview denials are audited");
  });
});

test("T23-05 commitImport enforces roles, invalid input and idempotent batch binding", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const { users, tokens } = await seedRoleTokens(prisma, orgId);
    const admin = users.get("ADMIN")!;
    const adminToken = tokens.get("ADMIN")!;

    const fileA = await uploadReadyFile(
      adminToken,
      csvBuffer([
        ["full name", "role", "email", "mobile", "joining date"],
        ["Commit Batch A", "EMPLOYEE", "commit-a@example.test", uniqueMobile(), "2026-05-01"],
      ]),
    );
    const fileB = await uploadReadyFile(
      adminToken,
      csvBuffer([
        ["full name", "role", "email", "mobile", "joining date"],
        ["Commit Batch B", "EMPLOYEE", "commit-b@example.test", uniqueMobile(), "2026-05-02"],
      ]),
    );
    const previewA = await previewImportCall(adminToken, { fileId: fileA });
    const previewB = await previewImportCall(adminToken, { fileId: fileB });
    assert.equal(previewA.response.status, 200, JSON.stringify(previewA.body));
    assert.equal(previewB.response.status, 200, JSON.stringify(previewB.body));
    const batchA = (previewA.body.data as ImportPreview).batchId;
    const batchB = (previewB.body.data as ImportPreview).batchId;

    for (const role of FORBIDDEN_ROLES) {
      const denied = await commitImportCall(
        tokens.get(role)!,
        batchA,
        randomUUID(),
      );
      assert.equal(denied.response.status, 403, role);
      assert.equal(denied.body.error?.code, "FORBIDDEN");
      assertValid(validators.error, denied.body, `commit forbidden ${role}`);
    }
    assert.equal(
      (await prisma.import_batch.findUniqueOrThrow({ where: { id: batchA } }))
        .status,
      "PREVIEWED",
      "forbidden roles do not commit",
    );

    const noKey = await commitImportCall(adminToken, batchA, null);
    assert.equal(noKey.response.status, 400);
    assert.equal(noKey.body.error?.code, "VALIDATION_FAILED");
    assertValid(validators.error, noKey.body, "commit missing key");

    const badBatchId = await commitImportCall(
      adminToken,
      "not-a-uuid",
      randomUUID(),
    );
    assert.equal(badBatchId.response.status, 400);
    assert.equal(badBatchId.body.error?.code, "VALIDATION_FAILED");
    assertValid(validators.error, badBatchId.body, "commit bad batch id");

    const unknownBatch = await commitImportCall(
      adminToken,
      randomUUID(),
      randomUUID(),
    );
    assert.equal(unknownBatch.response.status, 404);
    assert.equal(unknownBatch.body.error?.code, "NOT_FOUND");
    assertValid(validators.error, unknownBatch.body, "commit unknown batch");

    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T23 Commit Other ${otherOrgId}` },
    });
    const otherAdmin = await createUser(prisma, otherOrgId, "ADMIN");
    const otherFileId = await seedReadyImportFile(prisma, otherOrgId, {
      contentType: CSV_TYPE,
      sizeBytes: BigInt(10),
      userId: otherAdmin.id,
    });
    const otherBatch = await prisma.import_batch.create({
      data: {
        org_id: otherOrgId,
        file_id: otherFileId,
        status: "PREVIEWED",
        created_by: otherAdmin.id,
      },
    });
    const crossOrg = await commitImportCall(
      adminToken,
      otherBatch.id,
      randomUUID(),
    );
    assert.equal(crossOrg.response.status, 404);
    assert.equal(crossOrg.body.error?.code, "NOT_FOUND");
    assertValid(validators.error, crossOrg.body, "commit cross-org batch");

    const uploadedFileId = await seedReadyImportFile(prisma, orgId, {
      contentType: CSV_TYPE,
      sizeBytes: BigInt(10),
      userId: admin.id,
    });
    const uploadedBatch = await prisma.import_batch.create({
      data: {
        org_id: orgId,
        file_id: uploadedFileId,
        status: "UPLOADED",
        created_by: admin.id,
      },
    });
    const notPreviewed = await commitImportCall(
      adminToken,
      uploadedBatch.id,
      randomUUID(),
    );
    assert.equal(notPreviewed.response.status, 409);
    assert.equal(notPreviewed.body.error?.code, "CONFLICT");
    assertValid(validators.error, notPreviewed.body, "commit not previewed");

    const key = randomUUID();
    const committedA = await commitImportCall(adminToken, batchA, key);
    assert.equal(
      committedA.response.status,
      200,
      JSON.stringify(committedA.body),
    );
    assertValid(validators.success.commitImport, committedA.body, "commitImport A");
    const committedData = committedA.body.data as ImportPreview;
    assert.equal(committedData.createCount, 1);
    assert.equal(committedData.batchId, batchA);
    assert.equal(
      await prisma.user_account.count({
        where: { org_id: orgId, email: "commit-a@example.test" },
      }),
      1,
    );

    const sameKeyDifferentBatch = await commitImportCall(
      adminToken,
      batchB,
      key,
    );
    assert.equal(sameKeyDifferentBatch.response.status, 409);
    assert.equal(
      sameKeyDifferentBatch.body.error?.code,
      "IDEMPOTENCY_CONFLICT",
    );
    assertValid(
      validators.error,
      sameKeyDifferentBatch.body,
      "commit same key different batch",
    );
    assert.equal(
      (await prisma.import_batch.findUniqueOrThrow({ where: { id: batchB } }))
        .status,
      "PREVIEWED",
      "conflicting key does not commit another batch",
    );
    assert.equal(
      await prisma.user_account.count({
        where: { org_id: orgId, email: "commit-b@example.test" },
      }),
      0,
    );

    const replaySameKey = await commitImportCall(adminToken, batchA, key);
    assert.equal(replaySameKey.response.status, 200);
    assert.deepEqual(replaySameKey.body, committedA.body);

    const superCommit = await commitImportCall(
      tokens.get("SUPER_ADMIN")!,
      batchB,
      randomUUID(),
    );
    assert.equal(
      superCommit.response.status,
      200,
      JSON.stringify(superCommit.body),
    );
    assertValid(
      validators.success.commitImport,
      superCommit.body,
      "commitImport super admin",
    );
    assert.equal(
      (await prisma.import_batch.findUniqueOrThrow({ where: { id: batchB } }))
        .status,
      "COMMITTED",
    );
    assert.equal(
      await prisma.user_account.count({
        where: { org_id: orgId, email: "commit-b@example.test" },
      }),
      1,
    );

    const denyAudits = await prisma.security_audit_log.count({
      where: {
        org_id: orgId,
        action: "import.commitImport",
        result: "DENY",
      },
    });
    assert.ok(denyAudits >= 1, "commit denials are audited");
    const allowAudits = await prisma.security_audit_log.count({
      where: {
        org_id: orgId,
        action: "import.commitImport",
        result: "ALLOW",
      },
    });
    assert.ok(allowAudits >= 2, "commit successes are audited");
  });
});
