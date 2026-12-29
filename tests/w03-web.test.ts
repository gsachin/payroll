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
  addRequestMessageCore,
  cancelRequestCore,
  createCreditNoteCore,
  createInvoiceCore,
  createLeaveTypeCore,
  createPolicyVersionCore,
  createRequestCore,
  decideRequestCore,
  recordPaymentCore,
  reversePaymentCore,
  updateLeaveTypeCore,
  uploadReceiptCore,
  voidInvoiceCore,
  webLoginActionCore,
  type ActionContext,
  type ActionResult,
} from "../src/server/web/actions-core";
import {
  getInvoiceView,
  getLeaveBalancesView,
  getMyProfileView,
  getPolicyView,
  getRequestView,
  listAuditLogView,
  listInvoicesView,
  listLeaveTypesView,
  listPaymentsView,
  listRequestsView,
  previewInvoiceView,
} from "../src/server/web/queries";
import { resolveWebSession } from "../src/server/web/session-core";

const root = process.cwd();
const adminUrl = process.env.TARGET_DATABASE_URL;
const psqlBin = process.env.PSQL_BIN ?? "psql";
const prismaBin = path.join(root, "node_modules", ".bin", "prisma");
const BUCKET = "w03-private-bucket";

process.env.AUTH_SECRET ??= "w03-test-secret-0123456789abcdef";
process.env.PII_ENCRYPTION_KEY ??= Buffer.alloc(32, 13).toString("base64");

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
  process.env.FILE_STORAGE_ACCESS_KEY_ID = "w03-access-key";
  process.env.FILE_STORAGE_SECRET_ACCESS_KEY = "w03-secret-key";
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
      "TARGET_DATABASE_URL must point at a PostgreSQL 16 admin database for W03 tests",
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
  const name = `erp_w03_${process.pid}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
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
      data: {
        id: orgId,
        name: `W03 Organization ${orgId}`,
        state: "Maharashtra",
        state_code: "27",
      },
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
  const email = `w03-${role.toLowerCase()}-${id}@example.test`;
  const fullName = `W03 ${role}`;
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

let ipCounter = 40;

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

function assertOk<T>(result: ActionResult<T>, label: string): T {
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

async function seedProjectWorkforce(
  prisma: TestPrisma,
  orgId: string,
  input: {
    employeeId: string;
    markedById: string;
    dates: readonly string[];
    clientId?: string;
    roleId?: string;
  },
): Promise<{ projectId: string; placementId: string }> {
  const clientId =
    input.clientId ??
    (
      await prisma.client.create({
        data: {
          org_id: orgId,
          name: `W03 Client ${randomUUID().slice(0, 8)}`,
          address_line: "1 Market Street",
          city: "Mumbai",
          state: "Maharashtra",
          state_code: "27",
          pin_code: "400001",
          country: "IN",
        },
        select: { id: true },
      })
    ).id;
  const project = await prisma.project.create({
    data: {
      org_id: orgId,
      kind: "CLIENT",
      client_id: clientId,
      name: `W03 Site ${randomUUID().slice(0, 8)}`,
      status: "ACTIVE",
      start_date: dateOnly("2026-01-01"),
    },
    select: { id: true },
  });
  const roleId =
    input.roleId ??
    (
      await prisma.job_role.create({
        data: {
          org_id: orgId,
          code: `W03_${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`,
          name: "Security Guard",
          bill_rate_paise: BigInt(120000),
          cost_rate_paise: BigInt(80000),
          night_allowance_paise: BigInt(10000),
          other_allowance_paise: BigInt(5000),
        },
        select: { id: true },
      })
    ).id;
  const placement = await prisma.placement.create({
    data: {
      org_id: orgId,
      employee_id: input.employeeId,
      project_id: project.id,
      job_role_id: roleId,
      start_date: dateOnly("2026-01-01"),
      weekly_off_days: [],
    },
    select: { id: true },
  });
  for (const date of input.dates) {
    await prisma.attendance_day.create({
      data: {
        org_id: orgId,
        employee_id: input.employeeId,
        placement_id: placement.id,
        work_date: dateOnly(date),
        shift_no: 1,
        is_night_shift: false,
        status: "PRESENT",
        cost_rate_paise: BigInt(80000),
        bill_rate_paise: BigInt(120000),
        night_allowance_paise: BigInt(0),
        other_allowance_paise: BigInt(5000),
        marked_by_id: input.markedById,
        mark_source: "WEB",
        version: 1,
      },
    });
  }
  return { projectId: project.id, placementId: placement.id };
}

test("W03-01 end-to-end happy path per screen", async () => {
  await withFreshDatabase(async ({ prisma, orgId }) => {
    const admin = await createUser(prisma, orgId, "ADMIN");
    const employee = await createUser(prisma, orgId, "EMPLOYEE");
    const secondEmployee = await createUser(prisma, orgId, "EMPLOYEE");
    const adminLogin = await loginAs(prisma, admin);
    const employeeLogin = await loginAs(prisma, employee);
    const adminCtx = adminLogin.ctx;
    const employeeCtx = employeeLogin.ctx;

    for (const ctx of [adminCtx, employeeCtx]) {
      const pinResult = await setPin(
        prisma,
        ctx.actor,
        { password: PASSWORD, pin: PIN },
        { requestId: randomUUID() },
      );
      assert.equal(pinResult.ok, true, "setPin failed");
    }

    const first = await seedProjectWorkforce(prisma, orgId, {
      employeeId: employee.id,
      markedById: admin.id,
      dates: ["2026-11-02", "2026-11-03", "2026-11-04"],
    });
    const second = await seedProjectWorkforce(prisma, orgId, {
      employeeId: secondEmployee.id,
      markedById: admin.id,
      dates: ["2026-11-05"],
    });

    // /invoices/new: preview and create an invoice.
    const preview = await previewInvoiceView(
      prisma,
      adminCtx.actor,
      { projectId: first.projectId, month: "2026-11", kind: "REGULAR" },
      randomUUID(),
    );
    assert.equal(preview.lines.length, 3);
    assert.ok(preview.totalPaise > 0);
    assert.deepEqual(preview.warnings, []);

    const created = assertOk(
      await createInvoiceCore(
        adminCtx,
        { projectId: first.projectId, month: "2026-11", kind: "REGULAR" },
        PIN,
      ),
      "createInvoice",
    );
    assert.ok(created.id);
    assert.equal(created.status, "GENERATED");
    assert.equal(created.version, 1);
    assert.equal(created.lines.length, 3);
    assert.equal(created.outstandingPaise, created.totalPaise);

    // /invoices: list and filter.
    const invoiceList = await listInvoicesView(
      prisma,
      adminCtx.actor,
      { status: "GENERATED" },
      randomUUID(),
    );
    assert.equal(
      invoiceList.data.some((invoice) => invoice.id === created.id),
      true,
    );

    // /invoices/[id]: detail, payments, reversal, credit note.
    const detail = await getInvoiceView(
      prisma,
      adminCtx.actor,
      created.id!,
      randomUUID(),
    );
    assert.equal(detail.invoiceNumber, created.invoiceNumber);
    assert.equal(detail.lines.length, 3);
    const emptyPayments = await listPaymentsView(
      prisma,
      adminCtx.actor,
      created.id!,
      {},
      randomUUID(),
    );
    assert.equal(emptyPayments.data.length, 0);

    const payment = assertOk(
      await recordPaymentCore(
        adminCtx,
        created.id!,
        {
          amountPaise: 100000,
          receivedOn: "2026-12-06",
          method: "BANK_TRANSFER",
          reference: "W03-PAY-001",
        },
        PIN,
      ),
      "recordPayment",
    );
    assert.equal(payment.entryType, "PAYMENT");
    assert.equal(payment.amountPaise, 100000);
    const afterPayment = await getInvoiceView(
      prisma,
      adminCtx.actor,
      created.id!,
      randomUUID(),
    );
    assert.equal(afterPayment.status, "PARTIALLY_PAID");
    assert.equal(
      afterPayment.outstandingPaise,
      created.totalPaise - 100000,
    );
    const payments = await listPaymentsView(
      prisma,
      adminCtx.actor,
      created.id!,
      {},
      randomUUID(),
    );
    assert.equal(
      payments.data.some((entry) => entry.id === payment.id),
      true,
    );

    const reversal = assertOk(
      await reversePaymentCore(
        adminCtx,
        created.id!,
        payment.id,
        { reason: "Duplicate bank entry" },
        PIN,
      ),
      "reversePayment",
    );
    assert.equal(reversal.entryType, "REVERSAL");
    const afterReversal = await getInvoiceView(
      prisma,
      adminCtx.actor,
      created.id!,
      randomUUID(),
    );
    assert.equal(afterReversal.outstandingPaise, created.totalPaise);
    assert.equal(afterReversal.status, "GENERATED");

    const billedLine = created.lines.find((line) => line.lineTotalPaise > 0);
    assert.ok(billedLine, "invoice has a billed line");
    assert.ok(billedLine.id, "created invoice lines have ids");
    const creditNote = assertOk(
      await createCreditNoteCore(
        adminCtx,
        created.id!,
        {
          reason: "Billing adjustment",
          lines: [
            {
              invoiceLineId: billedLine.id,
              taxablePaise: billedLine.lineTotalPaise,
            },
          ],
        },
        PIN,
      ),
      "createCreditNote",
    );
    assert.match(creditNote.number, /^CN-\d{4}-\d{2}-\d{4}$/);
    assert.equal(creditNote.invoiceId, created.id);
    assert.equal(creditNote.taxablePaise, billedLine.lineTotalPaise);
    const afterCredit = await getInvoiceView(
      prisma,
      adminCtx.actor,
      created.id!,
      randomUUID(),
    );
    assert.equal(
      afterCredit.outstandingPaise,
      created.totalPaise - creditNote.totalPaise,
    );

    // A fresh invoice without payments or credit notes can be voided.
    const voidable = assertOk(
      await createInvoiceCore(
        adminCtx,
        { projectId: second.projectId, month: "2026-11", kind: "REGULAR" },
        PIN,
      ),
      "createInvoice for void",
    );
    const voided = assertOk(
      await voidInvoiceCore(
        adminCtx,
        voidable.id!,
        { reason: "Cancelled by client", version: voidable.version! },
        PIN,
      ),
      "voidInvoice",
    );
    assert.equal(voided.status, "VOID");
    assert.equal(voided.voidReason, "Cancelled by client");

    // /leave-types and /me/leave: leave type CRUD, balances and leave request.
    const leaveType = assertOk(
      await createLeaveTypeCore(adminCtx, {
        code: "CL",
        name: "Casual Leave",
        paid: true,
        billable: false,
        annualDays: 12,
        active: true,
      }),
      "createLeaveType",
    );
    assert.equal(leaveType.annualDays, 12);
    const leaveTypes = await listLeaveTypesView(
      prisma,
      employeeCtx.actor,
      {},
      randomUUID(),
    );
    assert.equal(
      leaveTypes.data.some((entry) => entry.id === leaveType.id),
      true,
    );
    const updatedType = assertOk(
      await updateLeaveTypeCore(adminCtx, leaveType.id, {
        annualDays: 15,
      }),
      "updateLeaveType",
    );
    assert.equal(updatedType.annualDays, 15);

    await prisma.leave_ledger_entry.create({
      data: {
        employee_id: employee.id,
        leave_type_id: leaveType.id,
        entry_type: "OPENING",
        days_delta: "5.00",
        effective_date: dateOnly("2026-01-01"),
        created_by: admin.id,
      },
    });
    const balances = await getLeaveBalancesView(
      prisma,
      employeeCtx.actor,
      {},
      randomUUID(),
    );
    const balance = balances.data.find(
      (entry) => entry.leaveTypeId === leaveType.id,
    );
    assert.equal(balance?.balanceDays, 5);

    const leaveRequest = assertOk(
      await createRequestCore(employeeCtx, {
        type: "LEAVE",
        leaveTypeId: leaveType.id,
        fromDate: "2026-12-07",
        toDate: "2026-12-08",
        message: "Family event",
      }),
      "createRequest leave",
    );
    assert.equal(leaveRequest.type, "LEAVE");
    assert.equal(leaveRequest.status, "WAITING");
    assert.equal(leaveRequest.details.requestedDays, 2);

    // /requests and /requests/[id]: inbox, message, decision and cancel.
    const inbox = await listRequestsView(
      prisma,
      adminCtx.actor,
      {},
      randomUUID(),
    );
    assert.equal(
      inbox.data.some((entry) => entry.id === leaveRequest.id),
      true,
    );
    const requestDetail = await getRequestView(
      prisma,
      adminCtx.actor,
      leaveRequest.id,
      randomUUID(),
    );
    assert.equal(requestDetail.id, leaveRequest.id);

    const withMessage = assertOk(
      await addRequestMessageCore(adminCtx, leaveRequest.id, {
        body: "Please add the reason in the request.",
      }),
      "addRequestMessage",
    );
    assert.equal(withMessage.messages.length, 1);
    assert.equal(
      withMessage.messages[0]?.body,
      "Please add the reason in the request.",
    );

    const approved = assertOk(
      await decideRequestCore(adminCtx, leaveRequest.id, {
        decision: "APPROVE",
        comment: "Approved",
        version: leaveRequest.version,
      }),
      "decideRequest",
    );
    assert.equal(approved.status, "APPROVED");
    assert.equal(approved.version, leaveRequest.version + 1);

    const payQuery = assertOk(
      await createRequestCore(employeeCtx, {
        type: "PAY_QUERY",
        category: "SALARY",
        message: "Please confirm the payslip deduction.",
      }),
      "createRequest pay query",
    );
    assert.equal(payQuery.status, "WAITING");
    const cancelled = assertOk(
      await cancelRequestCore(employeeCtx, payQuery.id, {
        reason: "Resolved directly with payroll",
        version: payQuery.version,
      }),
      "cancelRequest",
    );
    assert.equal(cancelled.status, "CANCELLED");

    // /requests/new: ask payroll admin request.
    const askAdmin = assertOk(
      await createRequestCore(employeeCtx, {
        type: "ASK_PAYROLL_ADMIN",
        category: "TAX",
        message: "Please confirm the TDS component.",
      }),
      "createRequest ask payroll admin",
    );
    assert.equal(askAdmin.type, "ASK_PAYROLL_ADMIN");
    assert.equal(askAdmin.status, "WAITING");

    // /me/expenses: upload receipt and claim expense.
    const receipt = assertOk(
      await uploadReceiptCore(employeeCtx, {
        fileName: "receipt.png",
        contentType: "image/png",
        bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      }),
      "uploadReceipt",
    );
    assert.equal(receipt.status, "READY");
    const expense = assertOk(
      await createRequestCore(employeeCtx, {
        type: "EXPENSE",
        amountPaise: 12345,
        expenseDate: "2026-12-05",
        category: "TRAVEL",
        receiptFileId: receipt.fileId,
        message: "Taxi to site",
      }),
      "createRequest expense",
    );
    assert.equal(expense.type, "EXPENSE");
    assert.equal(expense.details.amountPaise, 12345);
    assert.equal(expense.details.receiptFileId, receipt.fileId);

    // /me/profile: view details and request a profile change with step-up.
    const profile = await getMyProfileView(
      prisma,
      employeeCtx.actor,
      randomUUID(),
    );
    assert.equal(profile.id, employee.id);
    assert.equal(profile.fullName, employee.fullName);
    const mobile = "9876543210";
    const profileRequest = assertOk(
      await createRequestCore(
        employeeCtx,
        {
          type: "PROFILE_CHANGE",
          changes: { fullName: "Updated W03 Employee", mobile },
        },
        PIN,
      ),
      "createRequest profile change",
    );
    assert.equal(profileRequest.type, "PROFILE_CHANGE");
    assert.equal(profileRequest.details.redacted, true);
    assert.equal(
      JSON.stringify(profileRequest).includes(mobile),
      false,
      "profile change response must not leak sensitive values",
    );

    // /policy: get effective policy and create org/project versions.
    const defaultPolicy = await getPolicyView(
      prisma,
      adminCtx.actor,
      {},
      randomUUID(),
    );
    assert.equal(defaultPolicy.versionNo, 0);
    const orgPolicy = assertOk(
      await createPolicyVersionCore(
        adminCtx,
        {
          effectiveFrom: "2026-01-01",
          rules: { customNote: "w03-org", allowancesBillable: true },
        },
        PIN,
      ),
      "createPolicyVersion org",
    );
    assert.equal(orgPolicy.versionNo, 1);
    assert.equal(orgPolicy.rules.customNote, "w03-org");
    const loadedPolicy = await getPolicyView(
      prisma,
      adminCtx.actor,
      {},
      randomUUID(),
    );
    assert.equal(loadedPolicy.versionNo, 1);
    assert.equal(loadedPolicy.rules.customNote, "w03-org");
    const projectPolicy = assertOk(
      await createPolicyVersionCore(
        adminCtx,
        {
          projectId: first.projectId,
          effectiveFrom: "2026-01-01",
          rules: { customNote: "w03-project" },
        },
        PIN,
      ),
      "createPolicyVersion project",
    );
    assert.equal(projectPolicy.projectId, first.projectId);
    assert.equal(projectPolicy.rules.customNote, "w03-project");

    // /audit: audit log viewer shows recorded actions.
    const audit = await listAuditLogView(
      prisma,
      adminCtx.actor,
      { limit: 200 },
      randomUUID(),
    );
    const actions = new Set(audit.data.map((entry) => entry.action));
    assert.equal(actions.has("invoice.create"), true);
    assert.equal(actions.has("leaveType.create"), true);
    assert.equal(actions.has("requests.decideRequest"), true);
  });
});

test("W03-02 each forbidden role sees denial", async () => {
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
    const INVOICE_VIEW_ROLES = [
      "SUPER_ADMIN",
      "ADMIN",
      "SUPERVISOR",
      "VIEWER",
    ] as const;
    const PAYMENT_RECORD_ROLES = [
      "SUPER_ADMIN",
      "ADMIN",
      "SUPERVISOR",
    ] as const;
    const REQUEST_VIEW_ROLES = [
      "SUPER_ADMIN",
      "ADMIN",
      "SUPERVISOR",
      "EMPLOYEE",
    ] as const;
    const REQUEST_DECIDE_ROLES = [
      "SUPER_ADMIN",
      "ADMIN",
      "SUPERVISOR",
    ] as const;
    const SELF_SERVICE_ROLES = [
      "SUPER_ADMIN",
      "ADMIN",
      "SUPERVISOR",
      "EMPLOYEE",
    ] as const;
    const ALL_ROLES = ROLES;

    const matrix: Array<{
      name: string;
      allowed: readonly string[];
      call: (ctx: ActionContext) => Promise<{ ok: boolean; code?: string }>;
    }> = [
      {
        name: "listInvoices",
        allowed: INVOICE_VIEW_ROLES,
        call: (ctx) =>
          fromThrow(listInvoicesView(prisma, ctx.actor, {}, ctx.requestId)),
      },
      {
        name: "previewInvoice",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) =>
          fromThrow(previewInvoiceView(prisma, ctx.actor, {}, ctx.requestId)),
      },
      {
        name: "getInvoice",
        allowed: INVOICE_VIEW_ROLES,
        call: (ctx) =>
          fromThrow(
            getInvoiceView(prisma, ctx.actor, "bad-id", ctx.requestId),
          ),
      },
      {
        name: "createInvoice",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) => fromResult(createInvoiceCore(ctx, {})),
      },
      {
        name: "voidInvoice",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) => fromResult(voidInvoiceCore(ctx, "bad-id", {})),
      },
      {
        name: "listPayments",
        allowed: INVOICE_VIEW_ROLES,
        call: (ctx) =>
          fromThrow(
            listPaymentsView(
              prisma,
              ctx.actor,
              "bad-id",
              {},
              ctx.requestId,
            ),
          ),
      },
      {
        name: "recordPayment",
        allowed: PAYMENT_RECORD_ROLES,
        call: (ctx) => fromResult(recordPaymentCore(ctx, "bad-id", {})),
      },
      {
        name: "reversePayment",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) =>
          fromResult(reversePaymentCore(ctx, "bad-id", "bad-id", {})),
      },
      {
        name: "createCreditNote",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) => fromResult(createCreditNoteCore(ctx, "bad-id", {})),
      },
      {
        name: "listRequests",
        allowed: REQUEST_VIEW_ROLES,
        call: (ctx) =>
          fromThrow(listRequestsView(prisma, ctx.actor, {}, ctx.requestId)),
      },
      {
        name: "getRequest",
        allowed: REQUEST_VIEW_ROLES,
        call: (ctx) =>
          fromThrow(
            getRequestView(prisma, ctx.actor, "bad-id", ctx.requestId),
          ),
      },
      {
        name: "createRequest",
        allowed: REQUEST_VIEW_ROLES,
        call: (ctx) => fromResult(createRequestCore(ctx, {})),
      },
      {
        name: "addRequestMessage",
        allowed: REQUEST_VIEW_ROLES,
        call: (ctx) =>
          fromResult(addRequestMessageCore(ctx, "bad-id", {})),
      },
      {
        name: "decideRequest",
        allowed: REQUEST_DECIDE_ROLES,
        call: (ctx) => fromResult(decideRequestCore(ctx, "bad-id", {})),
      },
      {
        name: "cancelRequest",
        allowed: REQUEST_VIEW_ROLES,
        call: (ctx) => fromResult(cancelRequestCore(ctx, "bad-id", {})),
      },
      {
        name: "listLeaveTypes",
        allowed: ALL_ROLES,
        call: (ctx) =>
          fromThrow(
            listLeaveTypesView(prisma, ctx.actor, {}, ctx.requestId),
          ),
      },
      {
        name: "getLeaveBalances",
        allowed: ["EMPLOYEE"] as const,
        call: (ctx) =>
          fromThrow(
            getLeaveBalancesView(prisma, ctx.actor, {}, ctx.requestId),
          ),
      },
      {
        name: "createLeaveType",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) => fromResult(createLeaveTypeCore(ctx, {})),
      },
      {
        name: "updateLeaveType",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) => fromResult(updateLeaveTypeCore(ctx, "bad-id", {})),
      },
      {
        name: "getPolicy",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) =>
          fromThrow(getPolicyView(prisma, ctx.actor, {}, ctx.requestId)),
      },
      {
        name: "createPolicyVersion",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) => fromResult(createPolicyVersionCore(ctx, {})),
      },
      {
        name: "listAuditLog",
        allowed: ADMIN_ROLES_OK,
        call: (ctx) =>
          fromThrow(listAuditLogView(prisma, ctx.actor, {}, ctx.requestId)),
      },
      {
        name: "getMyProfile",
        allowed: SELF_SERVICE_ROLES,
        call: (ctx) =>
          fromThrow(getMyProfileView(prisma, ctx.actor, ctx.requestId)),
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

test("W03-03 no money arithmetic outside rules.ts (search output attached)", () => {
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
    "src/components/web",
    "src/server/web",
  ]) {
    walk(path.join(root, target));
  }

  const moneyArithmetic =
    /(?:\b[A-Za-z_$][\w$]*(?:Paise|Amount|Rate|Money|Price|Cost|Bill)[\w$]*\s*[+\-*/%]|[+\-*/%]\s*[A-Za-z_$][\w$]*(?:Paise|Amount|Rate|Money|Price|Cost|Bill)[\w$]*)/gi;
  const forbiddenFloatOrRounding =
    /\b(?:parseFloat|toFixed)\b|\bMath\.(?:round|floor|ceil|trunc)\b/g;
  const forbiddenPrisma =
    /\b(?:PrismaClient|TargetPrismaClient|getTargetPrisma|DbClient|@\/lib\/prisma|generated\/prisma)/g;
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
    if (relative.startsWith("src/components/")) {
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
    "src/app/api/invoices/route.ts",
    "src/app/api/invoices/summary/route.ts",
    "src/app/dashboard/invoices/page.tsx",
    "src/components/invoices/CreateInvoice.tsx",
    "src/components/invoices/GenerateInvoice.tsx",
    "src/components/invoices/InvoicesDashboard.tsx",
    "src/components/invoices/Payments.tsx",
    "src/components/invoices/PreviewInvoice.tsx",
    "src/components/invoices/Templates.tsx",
  ]) {
    assert.equal(
      existsSync(path.join(root, removed)),
      false,
      `${removed} still exists`,
    );
  }

  for (const page of [
    "src/app/(app)/invoices/page.tsx",
    "src/app/(app)/invoices/new/page.tsx",
    "src/app/(app)/invoices/[id]/page.tsx",
    "src/app/(app)/requests/page.tsx",
    "src/app/(app)/requests/new/page.tsx",
    "src/app/(app)/requests/[id]/page.tsx",
    "src/app/(app)/me/leave/page.tsx",
    "src/app/(app)/me/expenses/page.tsx",
    "src/app/(app)/me/profile/page.tsx",
    "src/app/(app)/policy/page.tsx",
    "src/app/(app)/leave-types/page.tsx",
    "src/app/(app)/audit/page.tsx",
  ]) {
    assert.equal(existsSync(path.join(root, page)), true, `${page} is missing`);
  }
  for (const actionFile of [
    "src/app/actions/billing.ts",
    "src/app/actions/requests.ts",
    "src/app/actions/admin.ts",
  ]) {
    assert.equal(
      existsSync(path.join(root, actionFile)),
      true,
      `${actionFile} is missing`,
    );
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
