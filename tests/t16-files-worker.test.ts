import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import test, { after, before } from "node:test";

import bcrypt from "bcryptjs";

import { POST as createUpload } from "../src/app/api/mobile/v1/files/upload-url/route";
import { POST as finalizeUpload } from "../src/app/api/mobile/v1/files/[id]/finalize/route";
import { POST as createDownload } from "../src/app/api/mobile/v1/files/[id]/download-url/route";
import { POST as login } from "../src/app/api/mobile/v1/auth/login/route";
import { createTargetPrisma } from "../src/server/platform/db";
import { disconnectTargetPrisma } from "../src/server/platform/runtime";
import { enqueueOutboxEvent } from "../src/server/platform/outbox";
import {
  claimNextOutboxEvent,
  executeOutboxJob,
  processNextOutboxEvent,
} from "../src/server/worker/outboxWorker";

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
const BUCKET = "t16-private-bucket";

process.env.AUTH_SECRET ??= "t16-test-secret-0123456789abcdef";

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
const unsignedAttempts: string[] = [];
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
    unsignedAttempts.push(`${request.method} ${key}`);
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
  if (request.method === "HEAD") {
    response.end();
    return;
  }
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
  process.env.FILE_STORAGE_ACCESS_KEY_ID = "t16-access-key";
  process.env.FILE_STORAGE_SECRET_ACCESS_KEY = "t16-secret-key";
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
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T16 tests",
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
  const name = `erp_t16_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
      data: { id: orgId, name: `T16 Organization ${orgId}` },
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
  const email = `t16-${id}@example.test`;
  await prisma.user_account.create({
    data: {
      id,
      org_id: orgId,
      role,
      full_name: `T16 ${role}`,
      email,
      password_hash: await bcrypt.hash(password, 4),
      status: "ACTIVE",
    },
  });
  await prisma.$executeRaw`
    INSERT INTO user_scope (user_id, scope_type, scope_id)
    VALUES (${id}::uuid, 'ORG', NULL)
  `;
  return { id, email, password, role };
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
      createUpload: success("/files/upload-url", "post"),
      finalizeUpload: success("/files/{id}/finalize", "post"),
      createDownload: success("/files/{id}/download-url", "post"),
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
    "x-forwarded-for": "203.0.113.61",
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
    data?: unknown;
    error?: {
      code?: string;
      message?: string;
      fields?: Array<{ path: string; code: string; message: string }>;
      details?: Record<string, unknown>;
    };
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
  assert.equal(result.response.status, 200, JSON.stringify(result.body));
  return (result.body.data as { accessToken: string }).accessToken;
}

type UploadBody = {
  data: { fileId: string; uploadUrl: string; expiresAt: string };
};

async function uploadReadyFile(
  prisma: TestPrisma,
  token: string,
  options: {
    kind?: "RECEIPT" | "IMPORT" | "LOGO";
    fileName?: string;
    contentType?: string;
    bytes?: Buffer;
  } = {},
): Promise<{ fileId: string; bytes: Buffer; sha256: string; storageKey: string }> {
  const bytes = options.bytes ?? Buffer.from(`receipt-${randomUUID()}`);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const created = await invoke(
    createUpload as Handler,
    makeRequest("POST", "/files/upload-url", {
      token,
      idempotencyKey: randomUUID(),
      body: {
        kind: options.kind ?? "RECEIPT",
        fileName: options.fileName ?? "receipt.png",
        contentType: options.contentType ?? "image/png",
        sizeBytes: bytes.length,
      },
    }),
  );
  assert.equal(created.response.status, 200, JSON.stringify(created.body));
  const upload = (created.body as UploadBody).data;
  const put = await fetch(upload.uploadUrl, {
    method: "PUT",
    headers: { "content-type": options.contentType ?? "image/png" },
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
  const row = await prisma.file_object.findUniqueOrThrow({
    where: { id: upload.fileId },
  });
  return {
    fileId: upload.fileId,
    bytes,
    sha256,
    storageKey: row.storage_key,
  };
}

test("T16-01 other user cannot get a download URL", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const uploader = await createUser(prisma, orgId, "EMPLOYEE");
    const other = await createUser(prisma, orgId, "EMPLOYEE");
    const uploaderToken = await loginUser(uploader);
    const otherToken = await loginUser(other);

    const file = await uploadReadyFile(prisma, uploaderToken);

    const denied = await invoke(
      createDownload as Handler,
      makeRequest("POST", `/files/${file.fileId}/download-url`, {
        token: otherToken,
        body: {},
      }),
      { id: file.fileId },
    );
    assert.equal(denied.response.status, 403);
    assertValid(validators.error, denied.body, "download denied");
    assert.equal(denied.body.error?.code, "FORBIDDEN");
    assert.equal(denied.body.data, undefined);

    const auditDeny = await prisma.security_audit_log.findFirst({
      where: { org_id: orgId, action: "file.createDownload", result: "DENY" },
    });
    assert.ok(auditDeny, "denied download is audited");

    const otherOrgId = randomUUID();
    await prisma.organization.create({
      data: { id: otherOrgId, name: `T16 Other Org ${otherOrgId}` },
    });
    const otherOrgUser = await createUser(prisma, otherOrgId, "ADMIN");
    const otherOrgToken = await loginUser(otherOrgUser);
    const crossOrg = await invoke(
      createDownload as Handler,
      makeRequest("POST", `/files/${file.fileId}/download-url`, {
        token: otherOrgToken,
        body: {},
      }),
      { id: file.fileId },
    );
    assert.equal(crossOrg.response.status, 404);
    assertValid(validators.error, crossOrg.body, "cross-org download");
    assert.equal(crossOrg.body.error?.code, "NOT_FOUND");

    const allowed = await invoke(
      createDownload as Handler,
      makeRequest("POST", `/files/${file.fileId}/download-url`, {
        token: uploaderToken,
        body: {},
      }),
      { id: file.fileId },
    );
    assert.equal(allowed.response.status, 200, JSON.stringify(allowed.body));
    assertValid(validators.success.createDownload, allowed.body, "download");
    const download = (allowed.body as {
      data: { url: string; expiresAt: string };
    }).data;
    assert.ok(download.url.includes("X-Amz-Signature="));
    assert.ok(
      Date.parse(download.expiresAt) > Date.now(),
      "download link is not already expired",
    );
    const fetched = await fetch(download.url);
    assert.equal(fetched.status, 200);
    assert.deepEqual(Buffer.from(await fetched.arrayBuffer()), file.bytes);

    const auditAllow = await prisma.security_audit_log.findFirst({
      where: { org_id: orgId, action: "file.createDownload", result: "ALLOW" },
    });
    assert.ok(auditAllow, "allowed download is audited");
  });
});

test("T16-02 wrong checksum refused", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const user = await createUser(prisma, orgId, "EMPLOYEE");
    const token = await loginUser(user);
    const bytes = Buffer.from("checksum-test-receipt");
    const wrongSha = createHash("sha256").update("different").digest("hex");
    const created = await invoke(
      createUpload as Handler,
      makeRequest("POST", "/files/upload-url", {
        token,
        idempotencyKey: randomUUID(),
        body: {
          kind: "RECEIPT",
          fileName: "receipt.png",
          contentType: "image/png",
          sizeBytes: bytes.length,
        },
      }),
    );
    assert.equal(created.response.status, 200);
    const upload = (created.body as UploadBody).data;
    const put = await fetch(upload.uploadUrl, {
      method: "PUT",
      headers: { "content-type": "image/png" },
      body: new Uint8Array(bytes),
    });
    assert.equal(put.status, 200);

    const wrong = await invoke(
      finalizeUpload as Handler,
      makeRequest("POST", `/files/${upload.fileId}/finalize`, {
        token,
        idempotencyKey: randomUUID(),
        body: { sha256: wrongSha },
      }),
      { id: upload.fileId },
    );
    assert.equal(wrong.response.status, 400);
    assertValid(validators.error, wrong.body, "wrong checksum");
    assert.equal(wrong.body.error?.code, "VALIDATION_FAILED");
    assert.ok(
      wrong.body.error?.fields?.some((field) => field.path === "sha256"),
      "checksum field error is reported",
    );
    const pending = await prisma.file_object.findUniqueOrThrow({
      where: { id: upload.fileId },
    });
    assert.equal(pending.status, "PENDING");
    assert.equal(pending.sha256, null);

    const correctSha = createHash("sha256").update(bytes).digest("hex");
    const key = randomUUID();
    const finalizeRequest = () =>
      makeRequest("POST", `/files/${upload.fileId}/finalize`, {
        token,
        idempotencyKey: key,
        body: { sha256: correctSha },
      });
    const correct = await invoke(
      finalizeUpload as Handler,
      finalizeRequest(),
      { id: upload.fileId },
    );
    assert.equal(correct.response.status, 200, JSON.stringify(correct.body));
    assertValid(validators.success.finalizeUpload, correct.body, "finalize");
    assert.deepEqual(correct.body.data, {
      fileId: upload.fileId,
      status: "READY",
    });

    const replay = await invoke(
      finalizeUpload as Handler,
      finalizeRequest(),
      { id: upload.fileId },
    );
    assert.equal(replay.response.status, 200);
    assert.deepEqual(replay.body, correct.body);

    const conflict = await invoke(
      finalizeUpload as Handler,
      makeRequest("POST", `/files/${upload.fileId}/finalize`, {
        token,
        idempotencyKey: key,
        body: { sha256: wrongSha },
      }),
      { id: upload.fileId },
    );
    assert.equal(conflict.response.status, 409);
    assert.equal(conflict.body.error?.code, "IDEMPOTENCY_CONFLICT");

    const ready = await prisma.file_object.findUniqueOrThrow({
      where: { id: upload.fileId },
    });
    assert.equal(ready.status, "READY");
    assert.equal(ready.sha256, correctSha);
    const audits = await prisma.security_audit_log.count({
      where: { org_id: orgId, action: "file.finalizeUpload", result: "ALLOW" },
    });
    assert.equal(audits, 1, "replay does not duplicate audit");
  });
});

test("T16-03 worker killed mid-job retries without duplicate output", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const aggregateId = randomUUID();
    const now = new Date("2026-12-27T10:00:00.000Z");
    const event = await enqueueOutboxEvent(prisma, {
      orgId,
      eventType: "file.generate",
      aggregateId,
      payload: {
        fileName: "report.txt",
        contentType: "text/plain",
        content: "worker output",
      },
      availableAt: new Date(now.getTime() - 1_000),
    });
    const claimed = await claimNextOutboxEvent(prisma, {
      now,
      leaseMs: 1_000,
    });
    assert.ok(claimed, "event was claimed");
    assert.equal(claimed!.id, event.id);
    assert.equal(claimed!.attempts, 1);

    // The worker writes output, then is killed before marking the row DONE.
    await executeOutboxJob(prisma, claimed!, { now });
    const afterCrash = await prisma.outbox_event.findUniqueOrThrow({
      where: { id: event.id },
    });
    assert.equal(afterCrash.status, "PROCESSING");

    const retried = await processNextOutboxEvent(prisma, {
      now: new Date(now.getTime() + 1_001),
      leaseMs: 1_000,
    });
    assert.equal(retried.processed, true);
    assert.equal(retried.eventId, event.id);
    assert.equal(retried.outcome, "DONE");

    const finished = await prisma.outbox_event.findUniqueOrThrow({
      where: { id: event.id },
    });
    assert.equal(finished.status, "DONE");
    assert.equal(finished.attempts, 2);
    assert.equal(finished.locked_at, null);

    const files = await prisma.file_object.findMany({
      where: { org_id: orgId },
    });
    assert.equal(files.length, 1, "retry did not create duplicate output row");
    assert.equal(files[0]?.storage_key, `outbox/${event.id}`);
    assert.equal(files[0]?.status, "READY");
    assert.equal(
      storedObjects.has(`outbox/${event.id}`),
      true,
      "output object exists in private storage",
    );
    const matchingKeys = [...storedObjects.keys()].filter(
      (key) => key === `outbox/${event.id}`,
    );
    assert.equal(matchingKeys.length, 1, "one storage key for one output");
  });
});

test("T16 worker retries failures with backoff and dead-letters", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const start = new Date("2026-12-27T11:00:00.000Z");
    const event = await enqueueOutboxEvent(prisma, {
      orgId,
      eventType: "test.alwaysFails",
      aggregateId: randomUUID(),
      payload: { reason: "boom" },
      availableAt: start,
    });
    const handlers = {
      "test.alwaysFails": async () => {
        throw new Error("simulated dependency outage");
      },
    };
    const first = await processNextOutboxEvent(prisma, {
      now: start,
      maxAttempts: 2,
      backoffMs: 1_000,
      handlers,
    });
    assert.equal(first.outcome, "RETRY");
    const retryRow = await prisma.outbox_event.findUniqueOrThrow({
      where: { id: event.id },
    });
    assert.equal(retryRow.status, "PENDING");
    assert.equal(retryRow.attempts, 1);
    assert.ok(retryRow.available_at.getTime() > start.getTime());
    assert.match(retryRow.last_error ?? "", /simulated dependency outage/);

    const tooEarly = await processNextOutboxEvent(prisma, {
      now: new Date(start.getTime() + 10),
      maxAttempts: 2,
      backoffMs: 1_000,
      handlers,
    });
    assert.equal(tooEarly.processed, false);

    const second = await processNextOutboxEvent(prisma, {
      now: new Date(retryRow.available_at.getTime() + 1),
      maxAttempts: 2,
      backoffMs: 1_000,
      handlers,
    });
    assert.equal(second.outcome, "DEAD_LETTER");
    const dead = await prisma.outbox_event.findUniqueOrThrow({
      where: { id: event.id },
    });
    assert.equal(dead.status, "FAILED");
    assert.equal(dead.attempts, 2);
    assert.ok(dead.last_error);

    const afterDead = await processNextOutboxEvent(prisma, {
      now: new Date(start.getTime() + 60_000),
      maxAttempts: 2,
      backoffMs: 1_000,
      handlers,
    });
    assert.equal(afterDead.processed, false, "dead-letter row is not retried");
  });
});

test("T16 file operations validate input, roles, uploader and replay", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const users = await Promise.all(
      ROLES.map((role) => createUser(prisma, orgId, role)),
    );
    const tokens = await Promise.all(users.map((user) => loginUser(user)));

    // Every role listed in openapi.yaml can create and finalize an upload.
    for (let index = 0; index < users.length; index += 1) {
      const token = tokens[index]!;
      const bytes = Buffer.from(`role-${users[index]!.role}`);
      const key = randomUUID();
      const body = {
        kind: "IMPORT" as const,
        fileName: "people.csv",
        contentType: "text/csv",
        sizeBytes: bytes.length,
      };
      const created = await invoke(
        createUpload as Handler,
        makeRequest("POST", "/files/upload-url", {
          token,
          idempotencyKey: key,
          body,
        }),
      );
      assert.equal(created.response.status, 200, JSON.stringify(created.body));
      assertValid(
        validators.success.createUpload,
        created.body,
        "createUpload",
      );
      const replay = await invoke(
        createUpload as Handler,
        makeRequest("POST", "/files/upload-url", {
          token,
          idempotencyKey: key,
          body,
        }),
      );
      assert.deepEqual(replay.body, created.body);
      const countForKey = await prisma.file_object.count({
        where: { org_id: orgId, uploaded_by: users[index]!.id },
      });
      assert.equal(countForKey, 1, "replay creates one pending file row");

      const upload = (created.body as UploadBody).data;
      assert.ok(upload.uploadUrl.includes("X-Amz-Signature="));
      assert.ok(Date.parse(upload.expiresAt) > Date.now());
      const put = await fetch(upload.uploadUrl, {
        method: "PUT",
        headers: { "content-type": "text/csv" },
        body: new Uint8Array(bytes),
      });
      assert.equal(put.status, 200);

      if (index === 0) {
        const other = tokens[1]!;
        const notUploader = await invoke(
          finalizeUpload as Handler,
          makeRequest("POST", `/files/${upload.fileId}/finalize`, {
            token: other,
            idempotencyKey: randomUUID(),
            body: { sha256: createHash("sha256").update(bytes).digest("hex") },
          }),
          { id: upload.fileId },
        );
        assert.equal(notUploader.response.status, 403);
        assert.equal(notUploader.body.error?.code, "FORBIDDEN");
      }

      const finalized = await invoke(
        finalizeUpload as Handler,
        makeRequest("POST", `/files/${upload.fileId}/finalize`, {
          token,
          idempotencyKey: randomUUID(),
          body: { sha256: createHash("sha256").update(bytes).digest("hex") },
        }),
        { id: upload.fileId },
      );
      assert.equal(
        finalized.response.status,
        200,
        JSON.stringify(finalized.body),
      );
    }

    const adminToken = tokens[1]!;
    const conflictKey = randomUUID();
    const firstUpload = await invoke(
      createUpload as Handler,
      makeRequest("POST", "/files/upload-url", {
        token: adminToken,
        idempotencyKey: conflictKey,
        body: {
          kind: "LOGO",
          fileName: "logo.png",
          contentType: "image/png",
          sizeBytes: 128,
        },
      }),
    );
    assert.equal(firstUpload.response.status, 200);
    const conflict = await invoke(
      createUpload as Handler,
      makeRequest("POST", "/files/upload-url", {
        token: adminToken,
        idempotencyKey: conflictKey,
        body: {
          kind: "LOGO",
          fileName: "other.png",
          contentType: "image/png",
          sizeBytes: 128,
        },
      }),
    );
    assert.equal(conflict.response.status, 409);
    assert.equal(conflict.body.error?.code, "IDEMPOTENCY_CONFLICT");

    const unauthenticated = await invoke(
      createUpload as Handler,
      makeRequest("POST", "/files/upload-url", {
        idempotencyKey: randomUUID(),
        body: {
          kind: "LOGO",
          fileName: "logo.png",
          contentType: "image/png",
          sizeBytes: 128,
        },
      }),
    );
    assert.equal(unauthenticated.response.status, 401);
    assert.equal(unauthenticated.body.error?.code, "UNAUTHENTICATED");

    const invalidEntries: Array<{
      handler: Handler;
      path: string;
      params?: Record<string, string>;
      body?: unknown;
    }> = [
      {
        handler: createUpload as Handler,
        path: "/files/upload-url",
        body: {
          kind: "UNKNOWN",
          fileName: "",
          contentType: "application/x-msdownload",
          sizeBytes: -1,
        },
      },
      {
        handler: createUpload as Handler,
        path: "/files/upload-url",
        body: {
          kind: "LOGO",
          fileName: "huge.png",
          contentType: "image/png",
          sizeBytes: 200 * 1024 * 1024,
        },
      },
      {
        handler: finalizeUpload as Handler,
        path: "/files/not-a-uuid/finalize",
        params: { id: "not-a-uuid" },
        body: { sha256: "short" },
      },
      {
        handler: createDownload as Handler,
        path: "/files/not-a-uuid/download-url",
        params: { id: "not-a-uuid" },
        body: {},
      },
    ];
    for (const entry of invalidEntries) {
      const result = await invoke(
        entry.handler,
        makeRequest("POST", entry.path, {
          token: adminToken,
          idempotencyKey: randomUUID(),
          body: entry.body,
        }),
        entry.params,
      );
      assert.equal(result.response.status, 400);
      assertValid(validators.error, result.body, "invalid input");
      assert.equal(result.body.error?.code, "VALIDATION_FAILED");
      assert.ok((result.body.error?.fields?.length ?? 0) > 0);
    }

    const missingId = randomUUID();
    const missing = await invoke(
      createDownload as Handler,
      makeRequest("POST", `/files/${missingId}/download-url`, {
        token: adminToken,
        body: {},
      }),
      { id: missingId },
    );
    assert.equal(missing.response.status, 404);
    assert.equal(missing.body.error?.code, "NOT_FOUND");
  });
});
