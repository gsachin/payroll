import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { createTargetPrisma } from "../src/server/platform/db";

const root = process.cwd();
const adminUrl = process.env.TARGET_DATABASE_URL;
const psqlBin = process.env.PSQL_BIN ?? "psql";
const prismaBin = path.join(root, "node_modules", ".bin", "prisma");

function siblingBinary(name: string, envName: string): string {
  const configured = process.env[envName];
  if (configured) {
    return configured;
  }
  return psqlBin.includes(path.sep)
    ? path.join(path.dirname(psqlBin), name)
    : name;
}

const pgDumpBin = siblingBinary("pg_dump", "PG_DUMP_BIN");
const pgRestoreBin = siblingBinary("pg_restore", "PG_RESTORE_BIN");

function requireAdminUrl(): string {
  if (!adminUrl) {
    throw new Error(
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for R01 tests",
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
    error: result.error,
  };
}

function databaseUrlFor(name: string): string {
  const url = new URL(requireAdminUrl());
  url.pathname = `/${name}`;
  return url.toString();
}

function createDatabase(prefix: string): { name: string; url: string } {
  const name = `erp_${prefix}_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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

function psqlText(url: string, sql: string): string {
  const result = run(psqlBin, [
    "--dbname",
    url,
    "-X",
    "-A",
    "-t",
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    sql,
  ]);
  assert.equal(
    result.status,
    0,
    `psql query failed:\n${result.combined}`,
  );
  return result.stdout.trim();
}

function listTables(url: string): string[] {
  const output = psqlText(
    url,
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name;",
  );
  return output.length === 0 ? [] : output.split(/\r?\n/);
}

function dataFingerprint(url: string): Record<string, string> {
  const fingerprint: Record<string, string> = {};
  for (const tableName of listTables(url)) {
    const quoted = tableName.replace(/"/g, '""');
    const row = psqlText(
      url,
      `SELECT count(*)::text || ':' || coalesce(md5(string_agg(t::text, E'\\n' ORDER BY t::text)), '') FROM public."${quoted}" t;`,
    );
    fingerprint[tableName] = row;
  }
  return fingerprint;
}

function schemaFingerprint(url: string): string {
  const result = run(pgDumpBin, [
    "--schema-only",
    "--no-owner",
    "--no-privileges",
    url,
  ]);
  assert.equal(
    result.status,
    0,
    `pg_dump schema failed:\n${result.combined}`,
  );
  return result.stdout
    .split(/\r?\n/)
    .filter(
      (line) =>
        !line.startsWith("--") &&
        !line.startsWith("\\restrict ") &&
        !line.startsWith("\\unrestrict "),
    )
    .join("\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

function walkFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(fullPath));
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }
  return files;
}

test("R01-02 restore drill passes", async () => {
  const source = createDatabase("r01_restore_src");
  const restored = createDatabase("r01_restore_dst");
  const backupDir = mkdtempSync(path.join(os.tmpdir(), "erp-r01-backup-"));
  const backupFile = path.join(backupDir, "backup.dump");
  const prisma = createTargetPrisma(source.url);

  try {
    const migrated = run(prismaBin, ["migrate", "deploy"], {
      TARGET_DATABASE_URL: source.url,
    });
    assert.equal(
      migrated.status,
      0,
      `migration failed before backup:\n${migrated.combined}`,
    );

    const orgId = randomUUID();
    const clientId = randomUUID();
    const userId = randomUUID();
    const projectId = randomUUID();
    const suffix = randomUUID().slice(0, 8);

    await prisma.organization.create({
      data: {
        id: orgId,
        name: `R01 Restore Org ${suffix}`,
        state: "Maharashtra",
        state_code: "27",
      },
    });
    await prisma.user_account.create({
      data: {
        id: userId,
        org_id: orgId,
        role: "ADMIN",
        full_name: "R01 Restore Admin",
        email: `r01-restore-${suffix}@example.test`,
        password_hash: "restore-drill-hash",
        status: "ACTIVE",
      },
    });
    await prisma.$executeRaw`
      INSERT INTO user_scope (user_id, scope_type, scope_id)
      VALUES (${userId}::uuid, 'ORG', NULL)
    `;
    await prisma.client.create({
      data: {
        id: clientId,
        org_id: orgId,
        name: `R01 Restore Client ${suffix}`,
        address_line: "1 Restore Road",
        city: "Pune",
        state: "Maharashtra",
        state_code: "27",
        pin_code: "411001",
        country: "IN",
      },
    });
    await prisma.project.create({
      data: {
        id: projectId,
        org_id: orgId,
        kind: "CLIENT",
        client_id: clientId,
        name: `R01 Restore Project ${suffix}`,
        status: "ACTIVE",
        start_date: new Date("2026-04-01T00:00:00.000Z"),
      },
    });
    await prisma.$disconnect();

    const dumped = run(pgDumpBin, [
      "--format=custom",
      "--no-owner",
      "--no-privileges",
      "--file",
      backupFile,
      source.url,
    ]);
    assert.equal(
      dumped.status,
      0,
      `pg_dump failed:\n${dumped.combined}`,
    );
    assert.ok(existsSync(backupFile), "pg_dump did not create a backup file");
    assert.ok(statSync(backupFile).size > 0, "backup file is empty");

    const restore = run(pgRestoreBin, [
      "--no-owner",
      "--no-privileges",
      "--exit-on-error",
      "--dbname",
      restored.url,
      backupFile,
    ]);
    assert.equal(
      restore.status,
      0,
      `pg_restore failed:\n${restore.combined}`,
    );

    const sourceData = dataFingerprint(source.url);
    const restoredData = dataFingerprint(restored.url);
    assert.deepEqual(
      restoredData,
      sourceData,
      "restored row counts/checksums differ from the backed-up database",
    );
    assert.ok(
      Object.keys(sourceData).length > 0,
      "source database had no tables",
    );
    assert.equal(
      psqlText(
        restored.url,
        `SELECT count(*) FROM public.organization WHERE id = '${orgId}'::uuid;`,
      ),
      "1",
      "seeded organization row missing after restore",
    );
    assert.equal(
      psqlText(
        restored.url,
        `SELECT count(*) FROM public.user_scope WHERE user_id = '${userId}'::uuid;`,
      ),
      "1",
      "seeded user scope row missing after restore",
    );
    assert.equal(
      schemaFingerprint(restored.url),
      schemaFingerprint(source.url),
      "restored schema differs from the backed-up database",
    );
  } finally {
    await prisma.$disconnect().catch(() => undefined);
    rmSync(backupDir, { recursive: true, force: true });
    dropDatabase(restored.name);
    dropDatabase(source.name);
  }
});

test("R01-04 no legacy unguarded API route or server action remains", () => {
  const apiRoot = path.join(root, "src", "app", "api");
  const publicRoutes = new Set([
    "mobile/v1/app/config/route.ts",
    "mobile/v1/auth/login/route.ts",
    "mobile/v1/auth/password/forgot/route.ts",
    "mobile/v1/auth/password/reset/route.ts",
    "mobile/v1/auth/refresh/route.ts",
  ]);

  const apiFiles = existsSync(apiRoot) ? walkFiles(apiRoot) : [];
  const routeFiles = apiFiles.filter((file) => file.endsWith("route.ts"));
  assert.ok(routeFiles.length > 0, "no API route files found");
  assert.equal(
    routeFiles.length,
    apiFiles.length,
    "unexpected non-route file under src/app/api",
  );

  for (const file of routeFiles) {
    const relative = path.relative(apiRoot, file).split(path.sep).join("/");
    const source = readFileSync(file, "utf8");
    assert.ok(
      relative.startsWith("mobile/v1/"),
      `legacy API route remains outside mobile/v1: ${relative}`,
    );
    assert.match(
      source,
      /createMobileRoute\(/,
      `API route is not wrapped by createMobileRoute: ${relative}`,
    );
    assert.match(
      source,
      /export\s+const\s+(GET|POST|PATCH|DELETE|PUT)\b/,
      `API route has no exported HTTP handler: ${relative}`,
    );
    const isPublic = /auth:\s*"public"/.test(source);
    if (isPublic) {
      assert.ok(
        publicRoutes.has(relative),
        `unexpected public API route: ${relative}`,
      );
    } else if (publicRoutes.has(relative)) {
      assert.fail(`expected public auth/config route: ${relative}`);
    }
  }

  const actionsRoot = path.join(root, "src", "app", "actions");
  const actionFiles = walkFiles(actionsRoot).filter(
    (file) => file.endsWith(".ts"),
  );
  const nonActionFiles = new Set([
    path.join(actionsRoot, "shared.ts"),
    path.join(actionsRoot, "types.ts"),
  ]);
  let checkedActions = 0;

  for (const file of actionFiles) {
    if (nonActionFiles.has(file)) {
      continue;
    }
    const relative = path.relative(root, file).split(path.sep).join("/");
    const source = readFileSync(file, "utf8");
    assert.match(source, /^\s*"use server";/m, `${relative} is missing "use server"`);

    if (relative === "src/app/actions/auth.ts") {
      const exported = [...source.matchAll(/export\s+async\s+function\s+(\w+)/g)].map(
        (match) => match[1],
      );
      assert.deepEqual(
        exported.sort(),
        ["loginAction", "logoutAction"],
        "unexpected export in intentionally public auth actions",
      );
      continue;
    }

    const chunks = source.split(/export\s+async\s+function\s+/).slice(1);
    assert.ok(chunks.length > 0, `${relative} has no exported server action`);
    for (const chunk of chunks) {
      const name = chunk.match(/^(\w+)/)?.[1] ?? "unknown";
      assert.match(
        chunk,
        /return\s+runAction\(|await\s+runAction\(/,
        `server action ${relative}:${name} does not go through runAction`,
      );
      checkedActions += 1;
    }
  }

  assert.ok(checkedActions > 0, "no guarded server actions were checked");

  const sourceFiles = [
    ...walkFiles(path.join(root, "src", "app")),
    ...(existsSync(path.join(root, "src", "server"))
      ? walkFiles(path.join(root, "src", "server"))
      : []),
  ].filter((file) => file.endsWith(".ts") || file.endsWith(".tsx"));

  for (const file of sourceFiles) {
    const relative = path.relative(root, file).split(path.sep).join("/");
    const source = readFileSync(file, "utf8");
    if (/^\s*["']use server["']\s*;?/m.test(source)) {
      assert.ok(
        relative.startsWith("src/app/actions/"),
        `use server directive found outside src/app/actions: ${relative}`,
      );
    }
  }
});
