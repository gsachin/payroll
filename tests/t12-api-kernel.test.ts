import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";

import { z } from "zod";

import { writeAuditLog } from "../src/server/platform/audit";
import { createTargetPrisma } from "../src/server/platform/db";
import { DomainError } from "../src/server/platform/errors";
import { enqueueOutboxEvent } from "../src/server/platform/outbox";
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

function requireAdminUrl(): string {
  if (!adminUrl) {
    throw new Error(
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T12 tests",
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
  const name = `erp_t12_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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

async function withFreshDatabase<T>(
  fn: (context: {
    db: { name: string; url: string };
    prisma: ReturnType<typeof createTargetPrisma>;
    orgId: string;
    userId: string;
  }) => Promise<T>,
): Promise<T> {
  const db = createFreshDatabase();
  const prisma = createTargetPrisma(db.url);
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
    const userId = randomUUID();
    await prisma.organization.create({
      data: { id: orgId, name: "T12 Organization" },
    });
    await prisma.user_account.create({
      data: {
        id: userId,
        org_id: orgId,
        role: "ADMIN",
        full_name: "T12 Admin",
        email: `t12-${userId}@example.test`,
        status: "ACTIVE",
      },
    });
    await prisma.$executeRaw`
      INSERT INTO user_scope (user_id, scope_type, scope_id)
      VALUES (${userId}::uuid, 'ORG', NULL)
    `;
    return await fn({ db, prisma, orgId, userId });
  } finally {
    await prisma.$disconnect();
    dropDatabase(db.name);
  }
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
  return {
    success: ajv.compile({
      $ref: `${rootId}#/paths/~1auth~1logout/post/responses/200/content/application~1json/schema`,
    }),
    error: ajv.compile({
      $ref: `${rootId}#/components/responses/Error`,
    }),
  };
}

const validators = loadOpenApiValidators();

function assertValidResponse(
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

type TestBody = { value: string };

function makeTestRoute(
  prisma: ReturnType<typeof createTargetPrisma>,
  userId: string,
  options: {
    idempotent?: boolean;
    roles?: Array<"ADMIN" | "SUPER_ADMIN" | "EMPLOYEE">;
    failAfterWrites?: boolean;
    delayMs?: number;
    onActorScopes?: (types: string[]) => void;
  } = {},
) {
  const bodySchema = z.object({ value: z.string().min(1) });
  return createRouteHandler({
    action: "test.createActivity",
    auth: "required",
    roles: options.roles ?? ["ADMIN"],
    body: bodySchema,
    idempotent: options.idempotent ?? true,
    handler: async ({ prisma: tx, actor, body, requestId }) => {
      if (!actor) {
        throw new DomainError("UNAUTHENTICATED", "Missing actor");
      }
      options.onActorScopes?.(actor.scopes.map((scope) => scope.type));
      const event = await tx.activity_event.create({
        data: {
          org_id: actor.orgId,
          actor_id: actor.id,
          verb: "created",
          entity_type: "test",
          entity_id: randomUUID(),
          summary: (body as TestBody).value,
          visibility: {},
        },
      });
      await writeAuditLog(tx, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "test.createActivity",
        entityType: "activity_event",
        entityId: event.id,
        result: "ALLOW",
        metadata: { value: (body as TestBody).value },
        requestId,
      });
      await enqueueOutboxEvent(tx, {
        orgId: actor.orgId,
        eventType: "test.activity.created",
        aggregateId: event.id,
        payload: { activityId: event.id },
      });
      if (options.failAfterWrites) {
        throw new Error(
          "secret-internal-detail postgres://admin:password@internal-host/db",
        );
      }
      if (options.delayMs) {
        await new Promise((resolve) => setTimeout(resolve, options.delayMs));
      }
      return {
        status: 201,
        data: {
          ok: true,
          id: event.id,
          value: (body as TestBody).value,
        },
        meta: { generated: true },
      };
    },
  }, {
    prisma,
    resolveSession: async (request) => {
      const authorization = request.headers.get("authorization");
      if (authorization === "Bearer valid-token") {
        return { userId };
      }
      return null;
    },
  });
}

function jsonRequest(
  body: unknown,
  options: { idempotencyKey?: string; authorization?: string | null } = {},
): Request {
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  if (options.authorization !== null) {
    headers.authorization = options.authorization ?? "Bearer valid-token";
  }
  if (options.idempotencyKey) {
    headers["idempotency-key"] = options.idempotencyKey;
  }
  return new Request("http://localhost/api/mobile/v1/test", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

test("T12-01 replayed key returns the identical response with one row written", async () => {
  await withFreshDatabase(async ({ prisma, orgId, userId }) => {
    const handler = makeTestRoute(prisma, userId);
    const key = randomUUID();

    const first = await handler(
      jsonRequest({ value: "alpha" }, { idempotencyKey: key }),
    );
    const firstBody = await first.json();
    assert.equal(first.status, 201);
    assertValidResponse(validators.success, firstBody, "first success");
    assert.ok(firstBody.requestId, "success response has requestId");

    const second = await handler(
      jsonRequest({ value: "alpha" }, { idempotencyKey: key }),
    );
    const secondBody = await second.json();
    assert.equal(second.status, 201);
    assert.deepEqual(secondBody, firstBody);

    const [activities, audits, outbox, keys] = await Promise.all([
      prisma.activity_event.count({ where: { org_id: orgId } }),
      prisma.security_audit_log.count({ where: { org_id: orgId } }),
      prisma.outbox_event.count({ where: { org_id: orgId } }),
      prisma.idempotency_key.count({ where: { org_id: orgId } }),
    ]);
    assert.equal(activities, 1, "domain row written once");
    assert.equal(audits, 1, "audit row written once");
    assert.equal(outbox, 1, "outbox row written once");
    assert.equal(keys, 1, "one idempotency key stored");

    const audit = await prisma.security_audit_log.findFirst({
      where: { org_id: orgId },
    });
    assert.equal(audit?.request_id, firstBody.requestId);
  });
});

test("T12-02 same key different body returns IDEMPOTENCY_CONFLICT", async () => {
  await withFreshDatabase(async ({ prisma, orgId, userId }) => {
    const handler = makeTestRoute(prisma, userId);
    const key = randomUUID();

    const first = await handler(
      jsonRequest({ value: "first" }, { idempotencyKey: key }),
    );
    assert.equal(first.status, 201);

    const second = await handler(
      jsonRequest({ value: "second" }, { idempotencyKey: key }),
    );
    const body = await second.json();
    assert.equal(second.status, 409);
    assertValidResponse(validators.error, body, "conflict error");
    assert.equal(body.error.code, "IDEMPOTENCY_CONFLICT");
    assert.match(body.requestId, /^[0-9a-f-]{36}$/i);

    const activities = await prisma.activity_event.count({
      where: { org_id: orgId },
    });
    const keys = await prisma.idempotency_key.count({
      where: { org_id: orgId },
    });
    assert.equal(activities, 1, "conflicting request writes nothing");
    assert.equal(keys, 1);
  });
});

test("T12-03 two concurrent calls with one key write once", async () => {
  await withFreshDatabase(async ({ prisma, orgId, userId }) => {
    const handler = makeTestRoute(prisma, userId, { delayMs: 80 });
    const key = randomUUID();

    const [first, second] = await Promise.all([
      handler(jsonRequest({ value: "concurrent" }, { idempotencyKey: key })),
      handler(jsonRequest({ value: "concurrent" }, { idempotencyKey: key })),
    ]);
    const [firstBody, secondBody] = await Promise.all([
      first.json(),
      second.json(),
    ]);
    assert.equal(first.status, 201);
    assert.equal(second.status, 201);
    assert.deepEqual(firstBody, secondBody);
    assertValidResponse(validators.success, firstBody, "concurrent success");

    const [activities, audits, outbox, keys] = await Promise.all([
      prisma.activity_event.count({ where: { org_id: orgId } }),
      prisma.security_audit_log.count({ where: { org_id: orgId } }),
      prisma.outbox_event.count({ where: { org_id: orgId } }),
      prisma.idempotency_key.count({ where: { org_id: orgId } }),
    ]);
    assert.equal(activities, 1, "concurrent domain write happened once");
    assert.equal(audits, 1);
    assert.equal(outbox, 1);
    assert.equal(keys, 1);
  });
});

test("T12-04 failure after domain write rolls back everything", async () => {
  await withFreshDatabase(async ({ prisma, orgId, userId }) => {
    const handler = makeTestRoute(prisma, userId, {
      failAfterWrites: true,
      idempotent: true,
    });
    const key = randomUUID();

    const response = await handler(
      jsonRequest({ value: "rollback" }, { idempotencyKey: key }),
    );
    const body = await response.json();
    assert.equal(response.status, 500);
    assertValidResponse(validators.error, body, "rollback error");
    assert.equal(body.error.code, "INTERNAL_ERROR");

    const [activities, audits, outbox, keys] = await Promise.all([
      prisma.activity_event.count({ where: { org_id: orgId } }),
      prisma.security_audit_log.count({ where: { org_id: orgId } }),
      prisma.outbox_event.count({ where: { org_id: orgId } }),
      prisma.idempotency_key.count({ where: { org_id: orgId } }),
    ]);
    assert.equal(activities, 0, "domain write rolled back");
    assert.equal(audits, 0, "audit write rolled back");
    assert.equal(outbox, 0, "outbox write rolled back");
    assert.equal(keys, 0, "idempotency key rolled back");
  });
});

test("T12-05 unknown error hides internals and returns requestId", async () => {
  await withFreshDatabase(async ({ prisma, userId }) => {
    const handler = makeTestRoute(prisma, userId, {
      failAfterWrites: true,
      idempotent: false,
    });

    const response = await handler(jsonRequest({ value: "boom" }));
    const body = await response.json();
    assert.equal(response.status, 500);
    assertValidResponse(validators.error, body, "internal error");
    assert.equal(body.error.code, "INTERNAL_ERROR");
    assert.doesNotMatch(
      JSON.stringify(body),
      /secret-internal-detail|password|postgres:\/\/|stack/i,
    );
    assert.match(body.requestId, /^[0-9a-f-]{36}$/i);
    assert.equal(response.headers.get("x-request-id"), body.requestId);
    assert.equal(body.error.details, undefined);
  });
});

test("T12 wrapper reloads role/status/scopes and validates input", async () => {
  await withFreshDatabase(async ({ prisma, orgId, userId }) => {
    let scopesSeen: string[] = [];
    const handler = makeTestRoute(prisma, userId, {
      idempotent: false,
      onActorScopes: (types) => {
        scopesSeen = types;
      },
    });

    await prisma.$executeRaw`
      INSERT INTO user_scope (user_id, scope_type, scope_id)
      VALUES (${userId}::uuid, 'PROJECT', ${randomUUID()}::uuid)
    `;

    const missingAuth = await handler(
      jsonRequest({ value: "ok" }, { authorization: null }),
    );
    const missingAuthBody = await missingAuth.json();
    assert.equal(missingAuth.status, 401);
    assertValidResponse(validators.error, missingAuthBody, "unauthenticated");
    assert.equal(missingAuthBody.error.code, "UNAUTHENTICATED");

    await prisma.user_account.update({
      where: { id: userId },
      data: { role: "EMPLOYEE" },
    });
    const wrongRole = await handler(jsonRequest({ value: "ok" }));
    const wrongRoleBody = await wrongRole.json();
    assert.equal(wrongRole.status, 403);
    assert.equal(wrongRoleBody.error.code, "FORBIDDEN");

    await prisma.user_account.update({
      where: { id: userId },
      data: { role: "ADMIN", status: "ARCHIVED" },
    });
    const archived = await handler(jsonRequest({ value: "ok" }));
    const archivedBody = await archived.json();
    assert.equal(archived.status, 401);
    assert.equal(archivedBody.error.code, "UNAUTHENTICATED");

    await prisma.user_account.update({
      where: { id: userId },
      data: { status: "ACTIVE" },
    });
    const invalid = await handler(jsonRequest({ value: "" }));
    const invalidBody = await invalid.json();
    assert.equal(invalid.status, 400);
    assertValidResponse(validators.error, invalidBody, "validation error");
    assert.equal(invalidBody.error.code, "VALIDATION_FAILED");
    assert.equal(invalidBody.error.fields[0].path, "value");
    assert.ok(invalidBody.error.fields[0].code);

    const ok = await handler(jsonRequest({ value: "valid" }));
    const okBody = await ok.json();
    assert.equal(ok.status, 201);
    assertValidResponse(validators.success, okBody, "wrapper success");
    assert.deepEqual(scopesSeen.sort(), ["ORG", "PROJECT"]);

    const activity = await prisma.activity_event.findFirst({
      where: { org_id: orgId },
    });
    assert.equal(activity?.summary, "valid");
  });
});
