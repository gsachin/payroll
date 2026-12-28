import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const adminUrl = process.env.TARGET_DATABASE_URL;
const psqlBin = process.env.PSQL_BIN ?? "psql";
const prismaBin = path.join(root, "node_modules", ".bin", "prisma");
const handoff = path.join(root, "payroll-chat-ui-ux", "payroll_handoff");
const schemaSql = path.join(handoff, "db", "schema.sql");
const constraintTestsSql = path.join(handoff, "db", "constraint_tests.sql");
const prismaSchema = path.join(root, "prisma", "schema.prisma");

function requireAdminUrl(): string {
  if (!adminUrl) {
    throw new Error(
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for T10 tests",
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

function createFreshDatabase(): { name: string; url: string } {
  const name = `erp_t10_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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

function withFreshDatabase<T>(fn: (db: { name: string; url: string }) => T): T {
  const db = createFreshDatabase();
  try {
    return fn(db);
  } finally {
    dropDatabase(db.name);
  }
}

function migrateDeploy(url: string) {
  return run(prismaBin, ["migrate", "deploy"], {
    TARGET_DATABASE_URL: url,
  });
}

test("T10-01 C01 to C14 all print PASS", () => {
  withFreshDatabase((db) => {
    const result = run(psqlBin, [
      "--dbname",
      db.url,
      "-X",
      "-v",
      "ON_ERROR_STOP=1",
      "-f",
      schemaSql,
      "-f",
      constraintTestsSql,
    ]);
    assert.equal(
      result.status,
      0,
      `psql schema + constraint tests failed:\n${result.combined}`,
    );
    for (let i = 1; i <= 14; i += 1) {
      const label = `C${String(i).padStart(2, "0")}`;
      assert.match(
        result.combined,
        new RegExp(`PASS ${label}\\b`),
        `missing PASS for ${label}:\n${result.combined}`,
      );
    }
    assert.doesNotMatch(result.combined, /FAIL C\d+/);
  });
});

test("T10-02 migration from empty database succeeds twice on fresh databases", () => {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    withFreshDatabase((db) => {
      const result = migrateDeploy(db.url);
      assert.equal(
        result.status,
        0,
        `migration attempt ${attempt} failed:\n${result.combined}`,
      );
    });
  }
});

test("T10-03 Prisma introspection shows no drift", () => {
  withFreshDatabase((db) => {
    const migrated = migrateDeploy(db.url);
    assert.equal(
      migrated.status,
      0,
      `migration failed before drift check:\n${migrated.combined}`,
    );
    const diff = run(
      prismaBin,
      [
        "migrate",
        "diff",
        "--from-config-datasource",
        "--to-schema",
        prismaSchema,
        "--exit-code",
      ],
      { TARGET_DATABASE_URL: db.url },
    );
    assert.equal(
      diff.status,
      0,
      `Prisma schema drift detected:\n${diff.combined}`,
    );
  });
});
