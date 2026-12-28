import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();

function read(relativePath: string): string {
  return readFileSync(path.join(root, relativePath), "utf8");
}

test("T03-01 demo credentials are removed from UI, seed and README", () => {
  const files = [
    "src/app/login/page.tsx",
    "prisma/seed.ts",
    "README.md",
  ];
  const forbidden = [
    "superadmin@admin.com",
    "SuperAdmin@123",
    "admin@admin.com",
    "Admin@123",
    "employee@employee.com",
    "Employee@123",
  ];

  for (const file of files) {
    const content = read(file);
    for (const value of forbidden) {
      assert.equal(
        content.includes(value),
        false,
        `${file} still contains demo credential value ${value}`,
      );
    }
  }

  assert.equal(
    read("src/app/login/page.tsx").includes("demoAccounts"),
    false,
    "login page still renders the demo accounts block",
  );
});

test("T03-02 tracked local databases and temporary scripts are removed and ignored", () => {
  const removedFiles = [
    "dev.db",
    "prisma/dev.db",
    "tmp-debug-project.mjs",
    "tmp-findfirst.js",
    "tmp-query.js",
    "scripts/create_test_employee.js",
  ];

  for (const file of removedFiles) {
    assert.equal(existsSync(path.join(root, file)), false, `${file} still exists`);
  }

  const gitignore = read(".gitignore");
  for (const pattern of ["node_modules", ".next", "dev.db", ".env"]) {
    assert.equal(
      gitignore.includes(pattern),
      true,
      `.gitignore does not cover ${pattern}`,
    );
  }
});

test("T03-03 package baseline, test script and CI gates are configured", () => {
  const pkg = JSON.parse(read("package.json")) as {
    scripts?: Record<string, string>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };

  const deps = { ...pkg.dependencies, ...pkg.devDependencies };

  assert.equal(deps.next, "16.5.3");
  assert.equal(deps["eslint-config-next"], "16.5.3");
  assert.equal(deps.zod, "4.6.7");
  assert.equal(deps.prisma, "7.10.1");
  assert.equal(deps["@prisma/client"], "7.10.1");
  assert.equal(deps.xlsx, undefined);
  assert.equal(pkg.dependencies?.["@auth/prisma-adapter"], undefined);
  assert.equal(pkg.dependencies?.["react-hook-form"], undefined);
  assert.equal(pkg.dependencies?.["@hookform/resolvers"], undefined);

  assert.ok(pkg.scripts?.["type-check"], "missing type-check script");
  assert.ok(pkg.scripts?.test, "missing test script");
  assert.ok(pkg.scripts?.lint, "missing lint script");
  assert.ok(pkg.scripts?.build, "missing build script");

  const ci = read(".github/workflows/ci.yml");
  for (const gate of [
    "npm ci",
    "npm run type-check",
    "npm run lint",
    "npm test",
    "npm run build",
    "npm audit",
  ]) {
    assert.equal(ci.includes(gate), true, `CI workflow does not run ${gate}`);
  }
});
