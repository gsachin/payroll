import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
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
  adjustAdvanceCore,
  correctDayCore,
  createAdjustmentCore,
  createRecoveryCore,
  draftPayRunCore,
  exitPersonCore,
  exportAttendanceCore,
  exportPayrollCore,
  finaliseSettlementCore,
  giveAdvanceCore,
  lockPayRunCore,
  markAttendanceCore,
  payLineCore,
  paySettlementCore,
  reversePayLineCore,
  saveTimesheetCore,
  voidPayRunCore,
  webLoginActionCore,
  type ActionContext,
  type ActionResult,
} from "../src/server/web/actions-core";
import {
  getAttendanceDayView,
  getAttendanceReportView,
  getDayHistoryView,
  getMyAttendanceView,
  getMyPayslipView,
  getPayRunView,
  getPayrollSummaryView,
  getRosterView,
  getSettlementView,
  getTimesheetView,
  listAdjustmentsView,
  listAdvancesView,
  listMyAdvancesView,
  listMyPayslipsView,
  listPayRunsView,
  listRecoveriesView,
} from "../src/server/web/queries";
import { resolveWebSession } from "../src/server/web/session-core";

const root = process.cwd();
const adminUrl = process.env.TARGET_DATABASE_URL;
const psqlBin = process.env.PSQL_BIN ?? "psql";
const prismaBin = path.join(root, "node_modules", ".bin", "prisma");
const BUCKET = "w02-private-bucket";

process.env.AUTH_SECRET ??= "w02-test-secret-0123456789abcdef";
process.env.PII_ENCRYPTION_KEY ??= Buffer.alloc(32, 12).toString("base64");

const ROLES = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "EMPLOYEE",
  "VIEWER",
] as const;
type TestRole = (typeof ROLES)[number];

const PASSWORD = "Password123!";
const PIN = "1234";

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
  process.env.FILE_STORAGE_ACCESS_KEY_ID = "w02-access-key";
  process.env.FILE_STORAGE_SECRET_ACCESS_KEY = "w02-secret-key";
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
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for W02 tests",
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
  const name = `erp_w02_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
      data: { id: orgId, name: `W02 Organization ${orgId}` },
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
  fullName: string;
};

async function createUser(
  prisma: TestPrisma,
  orgId: string,
  role: TestRole,
): Promise<TestUser> {
  const id = randomUUID();
  const email = `w02-${role.toLowerCase()}-${id}@example.test`;
  const fullName = `W02 ${role}`;
  await prisma.user_account.create({
    data: {
      id,
      org_id: orgId,
      role,
      full_name: fullName,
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
  return { id, email, password: PASSWORD, role, fullName };
}

let ipCounter = 20;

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

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

async function createProject(
  prisma: TestPrisma,
  orgId: string,
): Promise<{ id: string }> {
  return prisma.project.create({
    data: {
      org_id: orgId,
      kind: "INTERNAL",
      name: `W02 Site ${randomUUID().slice(0, 8)}`,
      status: "ACTIVE",
      start_date: dateOnly("2026-01-01"),
    },
    select: { id: true },
  });
}

async function createRole(
  prisma: TestPrisma,
  orgId: string,
): Promise<{ id: string }> {
  return prisma.job_role.create({
    data: {
      org_id: orgId,
      code: `W02_${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`,
      name: "Security Guard",
      bill_rate_paise: BigInt(120000),
      cost_rate_paise: BigInt(80000),
      night_allowance_paise: BigInt(10000),
      other_allowance_paise: BigInt(5000),
    },
    select: { id: true },
  });
}

async function createPlacement(
  prisma: TestPrisma,
  orgId: string,
  input: {
    employeeId: string;
    projectId: string;
    jobRoleId: string;
    supervisorId?: string;
  },
): Promise<{ id: string }> {
  return prisma.placement.create({
    data: {
      org_id: orgId,
      employee_id: input.employeeId,
      project_id: input.projectId,
      job_role_id: input.jobRoleId,
      supervisor_id: input.supervisorId ?? null,
      start_date: dateOnly("2026-01-01"),
      end_date: null,
      weekly_off_days: [],
    },
    select: { id: true },
  });
}

function assertOk<T>(
  result: ActionResult<T>,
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

test("W02-01 end-to-end happy path per screen", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const secondEmployee = await createUser(prisma, orgId, "EMPLOYEE");
    const adminLogin = await loginAs(prisma, admin);
    const employeeLogin = await loginAs(prisma, employee);
    const adminCtx = adminLogin.ctx;
    const employeeCtx = employeeLogin.ctx;

    const pinResult = await setPin(
      prisma,
      adminCtx.actor,
      { password: PASSWORD, pin: PIN },
      { requestId: randomUUID() },
    );
    assert.equal(pinResult.ok, true, "setPin failed");

    const project = await createProject(prisma, orgId);
    const role = await createRole(prisma, orgId);
    const placement = await createPlacement(prisma, orgId, {
      employeeId: employee.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: admin.id,
    });
    const secondPlacement = await createPlacement(prisma, orgId, {
      employeeId: secondEmployee.id,
      projectId: project.id,
      jobRoleId: role.id,
      supervisorId: admin.id,
    });

    // /attendance: roster, mark attendance, my attendance and timesheet.
    const rosterBefore = await getRosterView(
      prisma,
      adminCtx.actor,
      { projectId: project.id, date: "2026-02-02" },
      randomUUID(),
    );
    assert.equal(rosterBefore.rows.length, 2);
    assert.equal(rosterBefore.locked, false);
    assert.equal(
      rosterBefore.rows.some((row) => row.placementId === placement.id),
      true,
    );

    const marked = assertOk(
      await markAttendanceCore(adminCtx, {
        projectId: project.id,
        date: "2026-02-02",
        source: "WEB",
        rows: [
          {
            placementId: placement.id,
            status: "PRESENT",
            isNightShift: false,
            baseVersion: 0,
          },
        ],
      }),
      "markAttendance",
    );
    assert.equal(marked.accepted.length, 1);
    assert.equal(marked.rejected.length, 0);
    const accepted = marked.accepted[0]!;
    assert.equal(accepted.placementId, placement.id);
    assert.equal(accepted.version, 1);

    const rosterAfter = await getRosterView(
      prisma,
      adminCtx.actor,
      { projectId: project.id, date: "2026-02-02" },
      randomUUID(),
    );
    const markedRow = rosterAfter.rows.find(
      (row) => row.placementId === placement.id,
    );
    assert.equal(markedRow?.dayId, accepted.dayId);
    assert.equal(markedRow?.status, "PRESENT");
    assert.equal(markedRow?.version, 1);

    // A second employee's March day is used later for the exit settlement.
    const secondMark = assertOk(
      await markAttendanceCore(adminCtx, {
        projectId: project.id,
        date: "2026-03-02",
        source: "WEB",
        rows: [
          {
            placementId: secondPlacement.id,
            status: "PRESENT",
            isNightShift: false,
            baseVersion: 0,
          },
        ],
      }),
      "markAttendance second employee",
    );
    assert.equal(secondMark.accepted.length, 1);

    const dayView = await getAttendanceDayView(
      prisma,
      adminCtx.actor,
      accepted.dayId,
      randomUUID(),
    );
    assert.equal(dayView.id, accepted.dayId);
    assert.equal(dayView.status, "PRESENT");
    assert.equal(dayView.version, 1);

    const myAttendance = await getMyAttendanceView(
      prisma,
      employeeCtx.actor,
      { month: "2026-02" },
      randomUUID(),
    );
    assert.equal(
      myAttendance.data.some((day) => day.id === accepted.dayId),
      true,
    );

    // /me/timesheet: save and read back the week.
    const timesheet = assertOk(
      await saveTimesheetCore(employeeCtx, {
        weekStart: "2026-02-02",
        days: [
          {
            workDate: "2026-02-02",
            placementId: placement.id,
            status: "PRESENT",
          },
          { workDate: "2026-02-03", status: "WFH" },
        ],
        submit: true,
        version: 0,
      }),
      "saveTimesheet",
    );
    assert.equal(timesheet.version, 1);
    assert.equal(timesheet.status, "SUBMITTED");
    const loadedTimesheet = await getTimesheetView(
      prisma,
      employeeCtx.actor,
      timesheet.id,
      randomUUID(),
    );
    assert.equal(loadedTimesheet.id, timesheet.id);
    assert.equal(loadedTimesheet.days.length, 2);

    // /attendance/days/[id]: correct day and read its history.
    const corrected = assertOk(
      await correctDayCore(adminCtx, accepted.dayId, {
        status: "HALF_DAY",
        isNightShift: false,
        reason: "Half day worked",
        version: 1,
      }),
      "correctDay",
    );
    assert.equal(corrected.day.status, "HALF_DAY");
    assert.equal(corrected.day.version, 2);
    assert.equal(corrected.payEffect, "NONE");
    const history = await getDayHistoryView(
      prisma,
      adminCtx.actor,
      accepted.dayId,
      {},
      randomUUID(),
    );
    assert.equal(history.data.length, 1);
    assert.equal(history.data[0]?.reason, "Half day worked");
    assert.equal(
      (history.data[0]?.oldValues as { status?: string }).status,
      "PRESENT",
    );
    assert.equal(
      (history.data[0]?.newValues as { status?: string }).status,
      "HALF_DAY",
    );

    // /attendance/report: report and CSV export.
    const report = await getAttendanceReportView(
      prisma,
      adminCtx.actor,
      { month: "2026-02", projectId: project.id },
      randomUUID(),
    );
    const reportRow = report.data.find((row) => row.employeeId === employee.id);
    assert.equal(reportRow?.halfDay, 1);
    const attendanceExport = assertOk(
      await exportAttendanceCore(adminCtx, {
        month: "2026-02",
        projectId: project.id,
      }),
      "exportAttendance",
    );
    assert.equal(attendanceExport.status, "READY");
    assert.ok(attendanceExport.fileId.length > 0);

    // /payroll: summary and export.
    const summary = await getPayrollSummaryView(
      prisma,
      adminCtx.actor,
      { month: "2026-02", projectId: project.id },
      randomUUID(),
    );
    const summaryLine = summary.data.find(
      (line) => line.employeeId === employee.id,
    );
    assert.ok(summaryLine, "summary has the employee's line");
    assert.ok(summaryLine.netPaise > 0);
    const payrollExport = assertOk(
      await exportPayrollCore(adminCtx, {
        month: "2026-02",
        projectId: project.id,
      }),
      "exportPayroll",
    );
    assert.equal(payrollExport.status, "READY");
    assert.ok(payrollExport.fileId.length > 0);

    // /payroll/runs/[id]: draft, list, lock, pay, payslips and reverse.
    const draft = assertOk(
      await draftPayRunCore(adminCtx, {
        periodStart: "2026-02-01",
        periodEnd: "2026-02-28",
      }),
      "draftPayRun",
    );
    assert.equal(draft.status, "DRAFT");
    const draftedLine = draft.lines.find(
      (line) => line.employeeId === employee.id,
    );
    assert.ok(draftedLine, "draft has the employee's pay line");
    const runs = await listPayRunsView(prisma, adminCtx.actor, {}, randomUUID());
    assert.equal(runs.data.some((entry) => entry.id === draft.id), true);
    const loadedRun = await getPayRunView(
      prisma,
      adminCtx.actor,
      draft.id,
      randomUUID(),
    );
    assert.equal(loadedRun.id, draft.id);

    const locked = assertOk(
      await lockPayRunCore(
        adminCtx,
        draft.id,
        { version: draft.version, acknowledgeUnmarked: true },
        PIN,
      ),
      "lockPayRun",
    );
    assert.equal(locked.status, "LOCKED");
    const lockedLine = locked.lines.find(
      (line) => line.employeeId === employee.id,
    );
    assert.ok(lockedLine, "locked run keeps the pay line");

    const paidLine = assertOk(
      await payLineCore(
        adminCtx,
        lockedLine.id,
        {
          paidOn: "2026-02-28",
          reference: "NEFT-W02-001",
          version: lockedLine.version,
        },
        PIN,
      ),
      "payLine",
    );
    assert.equal(paidLine.status, "PAID");
    assert.ok(paidLine.paidAt);

    const payslips = await listMyPayslipsView(
      prisma,
      employeeCtx.actor,
      {},
      randomUUID(),
    );
    assert.equal(payslips.data.some((line) => line.id === lockedLine.id), true);
    const payslip = await getMyPayslipView(
      prisma,
      employeeCtx.actor,
      lockedLine.id,
      randomUUID(),
    );
    assert.equal(payslip.id, lockedLine.id);
    assert.equal(payslip.netPaise, lockedLine.netPaise);

    const reversed = assertOk(
      await reversePayLineCore(
        adminCtx,
        lockedLine.id,
        { reason: "Bank returned the transfer", version: paidLine.version },
        PIN,
      ),
      "reversePayLine",
    );
    assert.equal(reversed.status, "PAID");

    const adjustment = assertOk(
      await createAdjustmentCore(
        adminCtx,
        {
          employeeId: employee.id,
          amountPaise: 50000,
          reason: "Late joining bonus",
        },
        PIN,
      ),
      "createAdjustment",
    );
    assert.equal(adjustment.status, "PENDING");
    const adjustments = await listAdjustmentsView(
      prisma,
      adminCtx.actor,
      {},
      randomUUID(),
    );
    assert.equal(
      adjustments.data.some((row) => row.id === adjustment.id),
      true,
    );

    // /advances and /me/advances: give, adjust, list and recoveries.
    const given = assertOk(
      await giveAdvanceCore(
        adminCtx,
        {
          employeeIds: [employee.id],
          amountPaise: 500000,
          givenOn: "2026-03-01",
          note: "Festival advance",
        },
        PIN,
      ),
      "giveAdvance",
    );
    assert.equal(given.length, 1);
    assert.equal(given[0]?.outstandingPaise, 500000);
    const listedAdvances = await listAdvancesView(
      prisma,
      adminCtx.actor,
      {},
      randomUUID(),
    );
    assert.equal(
      listedAdvances.data.some((row) => row.id === given[0]?.id),
      true,
    );
    const myAdvances = await listMyAdvancesView(
      prisma,
      employeeCtx.actor,
      {},
      randomUUID(),
    );
    assert.equal(
      myAdvances.data.some((row) => row.id === given[0]?.id),
      true,
    );
    const adjusted = assertOk(
      await adjustAdvanceCore(
        adminCtx,
        given[0]!.id,
        { deltaPaise: -10000, note: "Partial waiver" },
        PIN,
      ),
      "adjustAdvance",
    );
    assert.equal(adjusted.outstandingPaise, 490000);

    const recovery = assertOk(
      await createRecoveryCore(
        adminCtx,
        {
          employeeId: employee.id,
          category: "Uniform",
          amountPaise: 30000,
          effectiveDate: "2026-03-01",
          reason: "Uniform cost",
        },
        PIN,
      ),
      "createRecovery",
    );
    assert.equal(recovery.status, "APPROVED");
    const recoveries = await listRecoveriesView(
      prisma,
      adminCtx.actor,
      {},
      randomUUID(),
    );
    assert.equal(
      recoveries.data.some((row) => row.id === recovery.id),
      true,
    );

    // /people/[id]/exit: exit, settlement, finalise and pay.
    const exited = assertOk(
      await exitPersonCore(
        adminCtx,
        secondEmployee.id,
        {
          lastWorkingDate: "2026-03-02",
          reason: "RESIGNATION",
          note: "Moved on",
        },
        PIN,
      ),
      "exitPerson",
    );
    assert.equal(exited.status, "PENDING");
    assert.equal(exited.employeeId, secondEmployee.id);
    const settlement = await getSettlementView(
      prisma,
      adminCtx.actor,
      exited.id,
      randomUUID(),
    );
    assert.equal(settlement.id, exited.id);
    assert.equal(settlement.netPaise, exited.netPaise);
    const finalised = assertOk(
      await finaliseSettlementCore(
        adminCtx,
        exited.id,
        { reason: "Finalised after review", version: settlement.version },
        PIN,
      ),
      "finaliseSettlement",
    );
    assert.equal(finalised.status, "FINALISED");
    assert.equal(finalised.version, settlement.version + 1);
    const paidSettlement = assertOk(
      await paySettlementCore(
        adminCtx,
        exited.id,
        {
          paidOn: "2026-03-05",
          reference: "NEFT-SETTLE-001",
          version: finalised.version,
        },
        PIN,
      ),
      "paySettlement",
    );
    assert.equal(paidSettlement.status, "PAID");
    assert.equal(paidSettlement.version, finalised.version + 1);
  });
});

test("W02-02 each forbidden role sees denial", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const loggedIn = new Map<TestRole, LoggedIn>();
    for (const role of ROLES) {
      const user = await createUser(prisma, orgId, role);
      loggedIn.set(role, await loginAs(prisma, user));
    }

    const fromResult = async (
      result: Promise<ActionResult<unknown>>,
    ): Promise<{ ok: boolean; code?: string }> => {
      const resolved = await result;
      return resolved.ok
        ? { ok: true }
        : { ok: false, code: resolved.error.code };
    };

    const fromThrow = async (
      result: Promise<unknown>,
    ): Promise<{ ok: boolean; code?: string }> => {
      try {
        await result;
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          code: error instanceof DomainError ? error.code : "INTERNAL_ERROR",
        };
      }
    };

    const ADMIN_ROLES_OK = ["SUPER_ADMIN", "ADMIN"] as const;
    const ATTENDANCE_MARK_ROLES = [
      "SUPER_ADMIN",
      "ADMIN",
      "SUPERVISOR",
    ] as const;
    const ATTENDANCE_VIEW_ROLES = [
      "SUPER_ADMIN",
      "ADMIN",
      "SUPERVISOR",
      "VIEWER",
    ] as const;
    const EMPLOYEE_ONLY = ["EMPLOYEE"] as const;

    const matrix: Array<{
      name: string;
      allowed: readonly string[];
      call: (ctx: ActionContext) => Promise<{ ok: boolean; code?: string }>;
    }> = [
      {
        name: "getRoster",
        allowed: ATTENDANCE_MARK_ROLES,
        call: (ctx) =>
          fromThrow(getRosterView(prisma, ctx.actor, {}, ctx.requestId)),
      },
      {
        name: "markAttendance",
        allowed: ATTENDANCE_MARK_ROLES,
        call: (ctx) => fromResult(markAttendanceCore(ctx, {})),
      },
      {
        name: "getMyAttendance",
        allowed: EMPLOYEE_ONLY,
        call: (ctx) =>
          fromThrow(getMyAttendanceView(prisma, ctx.actor, {}, ctx.requestId)),
      },
      {
        name: "saveTimesheet",
        allowed: EMPLOYEE_ONLY,
        call: (ctx) => fromResult(saveTimesheetCore(ctx, {})),
      },
      {
        name: "getTimesheet",
        allowed: ["SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE"],
        call: (ctx) =>
          fromThrow(
            getTimesheetView(prisma, ctx.actor, "bad-id", ctx.requestId),
          ),
      },
      {
        name: "getAttendanceDay",
        allowed: ATTENDANCE_MARK_ROLES,
        call: (ctx) =>
          fromThrow(
            getAttendanceDayView(prisma, ctx.actor, "bad-id", ctx.requestId),
          ),
      },
      {
        name: "correctDay",
        allowed: ATTENDANCE_MARK_ROLES,
        call: (ctx) => fromResult(correctDayCore(ctx, "bad-id", {})),
      },
      {
        name: "getDayHistory",
        allowed: ATTENDANCE_MARK_ROLES,
        call: (ctx) =>
          fromThrow(
            getDayHistoryView(prisma, ctx.actor, "bad-id", {}, ctx.requestId),
          ),
      },
      {
        name: "getAttendanceReport",
        allowed: ATTENDANCE_VIEW_ROLES,
        call: (ctx) =>
          fromThrow(
            getAttendanceReportView(prisma, ctx.actor, {}, ctx.requestId),
          ),
      },
      {
        name: "exportAttendance",
        allowed: ATTENDANCE_VIEW_ROLES,
        call: (ctx) => fromResult(exportAttendanceCore(ctx, {})),
      },
      {
        name: "getPayrollSummary",
        allowed: ATTENDANCE_VIEW_ROLES,
        call: (ctx) =>
          fromThrow(
            getPayrollSummaryView(prisma, ctx.actor, {}, ctx.requestId),
          ),
      },
      {
        name: "exportPayroll",
        allowed: ATTENDANCE_VIEW_ROLES,
        call: (ctx) => fromResult(exportPayrollCore(ctx, {})),
      },
      {
        name: "listPayRuns",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) =>
          fromThrow(listPayRunsView(prisma, ctx.actor, {}, ctx.requestId)),
      },
      {
        name: "getPayRun",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) =>
          fromThrow(getPayRunView(prisma, ctx.actor, "bad-id", ctx.requestId)),
      },
      {
        name: "draftPayRun",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) => fromResult(draftPayRunCore(ctx, {})),
      },
      {
        name: "lockPayRun",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) => fromResult(lockPayRunCore(ctx, "bad-id", {})),
      },
      {
        name: "voidPayRun",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) => fromResult(voidPayRunCore(ctx, "bad-id", {})),
      },
      {
        name: "payLine",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) => fromResult(payLineCore(ctx, "bad-id", {})),
      },
      {
        name: "reversePayLine",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) => fromResult(reversePayLineCore(ctx, "bad-id", {})),
      },
      {
        name: "listAdjustments",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) =>
          fromThrow(listAdjustmentsView(prisma, ctx.actor, {}, ctx.requestId)),
      },
      {
        name: "createAdjustment",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) => fromResult(createAdjustmentCore(ctx, {})),
      },
      {
        name: "listMyPayslips",
        allowed: EMPLOYEE_ONLY,
        call: (ctx) =>
          fromThrow(
            listMyPayslipsView(prisma, ctx.actor, {}, ctx.requestId),
          ),
      },
      {
        name: "getMyPayslip",
        allowed: EMPLOYEE_ONLY,
        call: (ctx) =>
          fromThrow(
            getMyPayslipView(prisma, ctx.actor, "bad-id", ctx.requestId),
          ),
      },
      {
        name: "listAdvances",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) =>
          fromThrow(listAdvancesView(prisma, ctx.actor, {}, ctx.requestId)),
      },
      {
        name: "listMyAdvances",
        allowed: EMPLOYEE_ONLY,
        call: (ctx) =>
          fromThrow(listMyAdvancesView(prisma, ctx.actor, {}, ctx.requestId)),
      },
      {
        name: "giveAdvance",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) => fromResult(giveAdvanceCore(ctx, {})),
      },
      {
        name: "adjustAdvance",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) => fromResult(adjustAdvanceCore(ctx, "bad-id", {})),
      },
      {
        name: "listRecoveries",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) =>
          fromThrow(listRecoveriesView(prisma, ctx.actor, {}, ctx.requestId)),
      },
      {
        name: "createRecovery",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) => fromResult(createRecoveryCore(ctx, {})),
      },
      {
        name: "getSettlement",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) =>
          fromThrow(
            getSettlementView(prisma, ctx.actor, "bad-id", ctx.requestId),
          ),
      },
      {
        name: "exitPerson",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) => fromResult(exitPersonCore(ctx, "bad-id", {})),
      },
      {
        name: "finaliseSettlement",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) =>
          fromResult(finaliseSettlementCore(ctx, "bad-id", {})),
      },
      {
        name: "paySettlement",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) => fromResult(paySettlementCore(ctx, "bad-id", {})),
      },
    ];

    for (const entry of matrix) {
      for (const role of ROLES) {
        const ctx = loggedIn.get(role)!.ctx;
        if (!entry.allowed.includes(role)) {
          const result = await entry.call(ctx);
          assert.equal(
            result.ok,
            false,
            `${role} should be denied ${entry.name}`,
          );
          assert.equal(
            result.code,
            "FORBIDDEN",
            `${role} ${entry.name} should return FORBIDDEN, got ${result.code}`,
          );
          continue;
        }
        const result = await entry.call(ctx);
        assert.notEqual(
          result.code,
          "FORBIDDEN",
          `${role} should pass the authorization gate for ${entry.name}`,
        );
      }
    }

    assert.equal(await resolveWebSession(prisma, "not-a-token"), null);
  });
});

test("W02-03 no money arithmetic outside rules.ts (search output attached)", () => {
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

  const rules = readFileSync(
    path.join(root, "src/server/domain/policy/rules.ts"),
    "utf8",
  );
  assert.equal(rules.includes("export function rupeesToPaise"), true);
  assert.equal(rules.includes("export function formatPaiseInr"), true);

  for (const removed of [
    "src/app/api/advances/route.ts",
    "src/app/api/payroll/route.ts",
    "src/app/api/payroll/payments/route.ts",
    "src/features/attendance/service.ts",
    "src/features/attendance/actions.ts",
    "src/features/attendance/schemas.ts",
    "src/components/attendance/AttendanceManagementPanel.tsx",
    "src/components/payroll/PayrollManagementScreen.tsx",
    "src/components/payroll/Advances.tsx",
    "src/components/payroll/FullAndFinal.tsx",
    "src/app/dashboard/attendance/page.tsx",
    "src/app/dashboard/payroll/page.tsx",
  ]) {
    assert.equal(existsSync(path.join(root, removed)), false, `${removed} still exists`);
  }

  for (const page of [
    "src/app/(app)/attendance/page.tsx",
    "src/app/(app)/attendance/days/[id]/page.tsx",
    "src/app/(app)/attendance/report/page.tsx",
    "src/app/(app)/me/attendance/page.tsx",
    "src/app/(app)/me/timesheet/page.tsx",
    "src/app/(app)/payroll/page.tsx",
    "src/app/(app)/payroll/runs/[id]/page.tsx",
    "src/app/(app)/advances/page.tsx",
    "src/app/(app)/me/advances/page.tsx",
    "src/app/(app)/me/payslips/page.tsx",
    "src/app/(app)/me/payslips/[id]/page.tsx",
    "src/app/(app)/people/[id]/exit/page.tsx",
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
});
