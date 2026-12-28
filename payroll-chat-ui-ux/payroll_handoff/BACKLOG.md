# Backlog (do in this order; one task per session)

Generated from tools/tasks.json. All 104 API operations are assigned exactly once.

## T01 — Map the existing code (no code changes)

Depends on: nothing
Read first: prisma/schema.prisma, src/, package.json, README.md

Steps:
1. Create docs/CODE_MAP.md
2. Table 1: every Prisma model and enum, its file:line, and the schema.sql table that replaces it (or "none")
3. Table 2: every API route method and server action, file:line, whether it checks auth, and the operationId that replaces it (or "none")
4. Table 3: every place that calculates pay, bill, tax or dates, file:line, and the formula as written
5. Table 4: every page under src/app and the parity-table task it serves
6. List every mismatch with the HLD/LLD under "Contradictions". Do not resolve them yourself

Also required: Each row cites a file:line that exists. A reviewer spot-checks 10 rows and finds no error

Done when `python3 handoff/tools/verify.py T01` passes and a reviewer approves.

## T03 — Green build, test runner and CI

Depends on: T01
Read first: package.json, analysis section 11

Steps:
1. Run npm ci, tsc --noEmit, next build and npm audit; paste real output into evidence
2. Fix compile errors
3. Upgrade vulnerable packages; check each version exists in the registry before pinning
4. Add a test runner and an npm test script
5. CI runs install, type-check, lint, test, build and audit
6. Remove demo credentials from the UI, seed and README; remove the committed dev.db and temporary scripts after checking nothing uses them

Also required: All commands exit 0 in CI from a clean checkout

Done when `python3 handoff/tools/verify.py T03` passes and a reviewer approves.

## T10 — Database from empty, with attack tests

Depends on: T03
Read first: db/schema.sql, db/constraint_tests.sql, LLD section 2

Steps:
1. Start PostgreSQL 16
2. Run: psql -v ON_ERROR_STOP=1 -f schema.sql -f constraint_tests.sql
3. The files have never been run: fix syntax or schema errors, never weaken a test, record each fix
4. Turn schema.sql into the first migration (keep raw SQL for constraints and triggers) and generate Prisma models from the database
5. Seed fixture data only

Required tests (put the ID in the test name):
- `T10-01` C01 to C14 all print PASS
- `T10-02` migration from empty database succeeds twice on fresh databases
- `T10-03` Prisma introspection shows no drift

Also required: Attach full psql output

Done when `python3 handoff/tools/verify.py T10` passes and a reviewer approves.

## T11 — Pure money and date rules

Depends on: T10
Read first: integration LLD 3.2 and 3.3; fixtures/canonical.json

Steps:
1. Create src/server/domain/policy/rules.ts with no I/O
2. Integer paise only; half-up once per item; CGST and SGST rounded separately
3. Day fractions from the policy snapshot; night allowance only when isNightShift
4. IST work date and month bounds helpers
5. Test loads canonical.json and compares exact values

Required tests (put the ID in the test name):
- `T11-01` FX-01 to FX-05 match exactly
- `T11-02` IST month boundary at 00:00 Asia/Kolkata
- `T11-03` future work date rejected
- `T11-04` no floating-point rounding drift over 10000 items

Done when `python3 handoff/tools/verify.py T11` passes and a reviewer approves.

## T12 — API kernel used by every endpoint

Depends on: T10
Read first: LLD 1.3, 1.4; openapi.yaml components

Steps:
1. One route wrapper: request id, authentication, role/status reloaded from DB, scope, zod validation, error mapping, response envelope
2. Idempotency service: insert key first, same transaction as the write, replay stored response, different body returns 409
3. Audit and outbox helpers inside the same transaction
4. Validate responses against openapi.yaml in tests

Required tests (put the ID in the test name):
- `T12-01` replayed key returns the identical response with one row written
- `T12-02` same key different body returns IDEMPOTENCY_CONFLICT
- `T12-03` two concurrent calls with one key write once
- `T12-04` failure after domain write rolls back everything
- `T12-05` unknown error hides internals and returns requestId

Done when `python3 handoff/tools/verify.py T12` passes and a reviewer approves.

## T13 — Sign in and sessions

Depends on: T12
Read first: LLD IAM-01; integration LLD 3.4 (refresh grace)

Steps:
1. Implement the listed operations
2. Rotate refresh tokens and revoke the family on reuse
3. Rate-limit login and reset

| Operation | Endpoint | Roles | Step-up | Idempotent |
| --- | --- | --- | --- | --- |
| `getAppConfig` | `GET /app/config` | PUBLIC |  |  |
| `login` | `POST /auth/login` | PUBLIC |  |  |
| `refresh` | `POST /auth/refresh` | PUBLIC |  |  |
| `logout` | `POST /auth/logout` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  |  |
| `forgotPassword` | `POST /auth/password/forgot` | PUBLIC |  |  |
| `resetPassword` | `POST /auth/password/reset` | PUBLIC |  |  |
| `changePassword` | `POST /me/password` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  |  |
| `getMe` | `GET /me` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  |  |
| `updatePreferences` | `PATCH /me/preferences` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  | yes |

For every operation also test: success, each forbidden role, invalid input, and replay if idempotent.

Required tests (put the ID in the test name):
- `T13-01` archived or exited user cannot sign in or refresh
- `T13-02` demoted user loses access on next request
- `T13-03` reused refresh token revokes the family
- `T13-04` lost refresh response is recoverable once within 60s

Done when `python3 handoff/tools/verify.py T13` passes and a reviewer approves.

## T14 — Capabilities and step-up

Depends on: T13
Read first: LLD 7.1; integration LLD 3.5

Steps:
1. Capability matrix in one file
2. PIN hashing, lockout, challenge, device key, single-use action-bound grant

| Operation | Endpoint | Roles | Step-up | Idempotent |
| --- | --- | --- | --- | --- |
| `getCapabilities` | `GET /me/capabilities` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  |  |
| `registerDeviceKey` | `POST /me/device-keys` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  |  |
| `setPin` | `POST /me/step-up/pin` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  |  |
| `stepUpChallenge` | `POST /me/step-up/challenge` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  |  |
| `stepUpVerify` | `POST /me/step-up/verify` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  |  |
| `resetPin` | `POST /admin/users/{id}/step-up/reset` | SUPER_ADMIN, ADMIN | yes | yes |

For every operation also test: success, each forbidden role, invalid input, and replay if idempotent.

Required tests (put the ID in the test name):
- `T14-01` every role against every matrix row
- `T14-02` grant reused or used for another resource is refused
- `T14-03` 5 wrong PINs lock for 15 minutes
- `T14-04` biometric refused on a shared-device session

Done when `python3 handoff/tools/verify.py T14` passes and a reviewer approves.

## T15 — Policy, organisation and audit log

Depends on: T14, T11
Read first: LLD PLT-05

Steps:
1. Versioned policy, never edited in place
2. Project override resolves over organisation default

| Operation | Endpoint | Roles | Step-up | Idempotent |
| --- | --- | --- | --- | --- |
| `getPolicy` | `GET /policy` | SUPER_ADMIN, ADMIN |  |  |
| `createPolicyVersion` | `POST /policy` | SUPER_ADMIN, ADMIN | yes | yes |
| `getOrganization` | `GET /organization` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  |  |
| `updateOrganization` | `PATCH /organization` | SUPER_ADMIN, ADMIN |  | yes |
| `listAuditLog` | `GET /audit-log` | SUPER_ADMIN, ADMIN |  |  |

For every operation also test: success, each forbidden role, invalid input, and replay if idempotent.

Required tests (put the ID in the test name):
- `T15-01` old pay snapshot unchanged after a new policy version
- `T15-02` non-admin cannot write

Done when `python3 handoff/tools/verify.py T15` passes and a reviewer approves.

## T16 — Files and worker

Depends on: T14
Read first: LLD PLT-02 and 3.3

Steps:
1. Private bucket, short-lived signed URLs, size/type/checksum checks
2. Outbox worker with FOR UPDATE SKIP LOCKED, retries, dead letter

| Operation | Endpoint | Roles | Step-up | Idempotent |
| --- | --- | --- | --- | --- |
| `createUpload` | `POST /files/upload-url` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  | yes |
| `finalizeUpload` | `POST /files/{id}/finalize` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  | yes |
| `createDownload` | `POST /files/{id}/download-url` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  |  |

For every operation also test: success, each forbidden role, invalid input, and replay if idempotent.

Required tests (put the ID in the test name):
- `T16-01` other user cannot get a download URL
- `T16-02` wrong checksum refused
- `T16-03` worker killed mid-job retries without duplicate output

Done when `python3 handoff/tools/verify.py T16` passes and a reviewer approves.

## T20 — Clients, projects, roles

Depends on: T15
Read first: LLD SET-01..04

Steps:
1. Implement operations; internal projects have no client; archive instead of delete

| Operation | Endpoint | Roles | Step-up | Idempotent |
| --- | --- | --- | --- | --- |
| `listClients` | `GET /clients` | SUPER_ADMIN, ADMIN, VIEWER |  |  |
| `createClient` | `POST /clients` | SUPER_ADMIN, ADMIN |  | yes |
| `updateClient` | `PATCH /clients/{id}` | SUPER_ADMIN, ADMIN |  | yes |
| `listProjects` | `GET /projects` | SUPER_ADMIN, ADMIN, SUPERVISOR, VIEWER |  |  |
| `createProject` | `POST /projects` | SUPER_ADMIN, ADMIN |  | yes |
| `updateProject` | `PATCH /projects/{id}` | SUPER_ADMIN, ADMIN |  | yes |
| `listJobRoles` | `GET /roles` | SUPER_ADMIN, ADMIN |  |  |
| `createJobRole` | `POST /roles` | SUPER_ADMIN, ADMIN |  | yes |
| `updateJobRole` | `PATCH /roles/{id}` | SUPER_ADMIN, ADMIN |  | yes |

For every operation also test: success, each forbidden role, invalid input, and replay if idempotent.

Required tests (put the ID in the test name):
- `T20-01` rate change leaves existing attendance rates
- `T20-02` missing address field returns field error
- `T20-03` stale version returns VERSION_CONFLICT

Done when `python3 handoff/tools/verify.py T20` passes and a reviewer approves.

## T22 — People

Depends on: T14, T16
Read first: LLD PPL-01..03, PPL-05

Steps:
1. Encrypt bank and ID; mask in every response
2. Archive-first

| Operation | Endpoint | Roles | Step-up | Idempotent |
| --- | --- | --- | --- | --- |
| `listPeople` | `GET /people` | SUPER_ADMIN, ADMIN, SUPERVISOR, VIEWER |  |  |
| `createPerson` | `POST /people` | SUPER_ADMIN, ADMIN |  | yes |
| `getPerson` | `GET /people/{id}` | SUPER_ADMIN, ADMIN, SUPERVISOR, VIEWER |  |  |
| `updatePerson` | `PATCH /people/{id}` | SUPER_ADMIN, ADMIN | yes | yes |
| `deleteTestPerson` | `DELETE /people/{id}` | SUPER_ADMIN, ADMIN | yes | yes |
| `archivePerson` | `POST /people/{id}/archive` | SUPER_ADMIN, ADMIN | yes | yes |

For every operation also test: success, each forbidden role, invalid input, and replay if idempotent.

Required tests (put the ID in the test name):
- `T22-01` no response or log contains a full bank or ID number
- `T22-02` delete with history returns HAS_HISTORY
- `T22-03` employee cannot read another person

Done when `python3 handoff/tools/verify.py T22` passes and a reviewer approves.

## T21 — Placements and holidays

Depends on: T20, T22
Read first: LLD SET-05; decisions N-02, N-04

Steps:
1. End or transfer by setting dates; never delete

| Operation | Endpoint | Roles | Step-up | Idempotent |
| --- | --- | --- | --- | --- |
| `listPlacements` | `GET /placements` | SUPER_ADMIN, ADMIN, SUPERVISOR |  |  |
| `createPlacement` | `POST /placements` | SUPER_ADMIN, ADMIN |  | yes |
| `updatePlacement` | `PATCH /placements/{id}` | SUPER_ADMIN, ADMIN |  | yes |
| `listHolidays` | `GET /holidays` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  |  |
| `createHoliday` | `POST /holidays` | SUPER_ADMIN, ADMIN |  | yes |

For every operation also test: success, each forbidden role, invalid input, and replay if idempotent.

Required tests (put the ID in the test name):
- `T21-01` overlap with ended placement returns 409
- `T21-02` shortening past marked days is refused with a clear message
- `T21-03` cross-organisation id returns 404

Done when `python3 handoff/tools/verify.py T21` passes and a reviewer approves.

## T23 — Spreadsheet import

Depends on: T22
Read first: LLD PPL-02

Steps:
1. Preview writes no people; commit is idempotent; replace the xlsx package; enforce row and size limits

| Operation | Endpoint | Roles | Step-up | Idempotent |
| --- | --- | --- | --- | --- |
| `previewImport` | `POST /people/import/preview` | SUPER_ADMIN, ADMIN |  | yes |
| `commitImport` | `POST /people/import/{batchId}/commit` | SUPER_ADMIN, ADMIN |  | yes |

For every operation also test: success, each forbidden role, invalid input, and replay if idempotent.

Required tests (put the ID in the test name):
- `T23-01` preview changes nothing
- `T23-02` double commit imports once
- `T23-03` formula cells are neutralised

Done when `python3 handoff/tools/verify.py T23` passes and a reviewer approves.

## T24 — Mark attendance

Depends on: T21, T11
Read first: integration LLD 3.4; decisions N-01, N-03, N-10

Steps:
1. One savepoint per row; snapshot rates at first mark; never reprice on resave; reject locked periods

| Operation | Endpoint | Roles | Step-up | Idempotent |
| --- | --- | --- | --- | --- |
| `getRoster` | `GET /attendance/roster` | SUPER_ADMIN, ADMIN, SUPERVISOR |  |  |
| `markAttendance` | `POST /attendance/batches` | SUPER_ADMIN, ADMIN, SUPERVISOR |  | yes |
| `getMyAttendance` | `GET /me/attendance` | EMPLOYEE |  |  |

For every operation also test: success, each forbidden role, invalid input, and replay if idempotent.

Required tests (put the ID in the test name):
- `T24-01` one bad row does not abort the others
- `T24-02` two supervisors: second gets VERSION_CONFLICT with current value
- `T24-03` supervisor cannot mark a site they do not supervise
- `T24-04` locked period returns PERIOD_LOCKED
- `T24-05` resave keeps rates

Done when `python3 handoff/tools/verify.py T24` passes and a reviewer approves.

## T25 — Correct a day and reports

Depends on: T24, T16
Read first: LLD TIME-02, TIME-03

Steps:
1. Append attendance_change on every correction; after lock Admin plus step-up creates adjustment or credit-note-due

| Operation | Endpoint | Roles | Step-up | Idempotent |
| --- | --- | --- | --- | --- |
| `correctDay` | `PATCH /attendance/days/{id}` | SUPER_ADMIN, ADMIN, SUPERVISOR |  | yes |
| `getDayHistory` | `GET /attendance/days/{id}/history` | SUPER_ADMIN, ADMIN, SUPERVISOR |  |  |
| `getAttendanceReport` | `GET /attendance/report` | SUPER_ADMIN, ADMIN, SUPERVISOR, VIEWER |  |  |
| `exportAttendance` | `POST /attendance/report/export` | SUPER_ADMIN, ADMIN, SUPERVISOR, VIEWER |  | yes |

For every operation also test: success, each forbidden role, invalid input, and replay if idempotent.

Required tests (put the ID in the test name):
- `T25-01` supervisor cannot correct a locked day
- `T25-02` history keeps old and new values
- `T25-03` CSV with commas and newlines parses back

Done when `python3 handoff/tools/verify.py T25` passes and a reviewer approves.

## T30 — Draft and lock pay runs

Depends on: T24, T15
Read first: integration LLD 3.2

Steps:
1. Claim every considered day with an item, including zero amounts
2. Draft recalculation replaces its items
3. Lock freezes; void marks items voided in the same transaction

| Operation | Endpoint | Roles | Step-up | Idempotent |
| --- | --- | --- | --- | --- |
| `getPayrollSummary` | `GET /payroll/summary` | SUPER_ADMIN, ADMIN, SUPERVISOR, VIEWER |  |  |
| `exportPayroll` | `POST /payroll/export` | SUPER_ADMIN, ADMIN, SUPERVISOR, VIEWER |  | yes |
| `listPayRuns` | `GET /payroll/runs` | SUPER_ADMIN, ADMIN |  |  |
| `draftPayRun` | `POST /payroll/runs` | SUPER_ADMIN, ADMIN |  | yes |
| `getPayRun` | `GET /payroll/runs/{id}` | SUPER_ADMIN, ADMIN |  |  |
| `lockPayRun` | `POST /payroll/runs/{id}/lock` | SUPER_ADMIN, ADMIN | yes | yes |
| `voidPayRun` | `POST /payroll/runs/{id}/void` | SUPER_ADMIN, ADMIN | yes | yes |

For every operation also test: success, each forbidden role, invalid input, and replay if idempotent.

Required tests (put the ID in the test name):
- `T30-01` FX-01 through the API
- `T30-02` overlapping period refused
- `T30-03` late-marked day is picked up once
- `T30-04` FX-06 absent corrected after lock is paid once
- `T30-05` unmarked days block lock without acknowledgement

Done when `python3 handoff/tools/verify.py T30` passes and a reviewer approves.

## T31 — Pay, reverse, adjust, payslips

Depends on: T30, T16
Read first: LLD PAY-02, PAY-05

Steps:
1. Pay only locked pending lines; reversal is a new record; payslip PDF from snapshot

| Operation | Endpoint | Roles | Step-up | Idempotent |
| --- | --- | --- | --- | --- |
| `payLine` | `POST /payroll/lines/{id}/pay` | SUPER_ADMIN, ADMIN | yes | yes |
| `reversePayLine` | `POST /payroll/lines/{id}/reverse` | SUPER_ADMIN, ADMIN | yes | yes |
| `listAdjustments` | `GET /payroll/adjustments` | SUPER_ADMIN, ADMIN |  |  |
| `createAdjustment` | `POST /payroll/adjustments` | SUPER_ADMIN, ADMIN | yes | yes |
| `listMyPayslips` | `GET /me/payslips` | EMPLOYEE |  |  |
| `getMyPayslip` | `GET /me/payslips/{id}` | EMPLOYEE |  |  |

For every operation also test: success, each forbidden role, invalid input, and replay if idempotent.

Required tests (put the ID in the test name):
- `T31-01` double pay refused
- `T31-02` PDF totals equal pay line
- `T31-03` employee sees only own payslips
- `T31-04` negative adjustment larger than pay carries forward

Done when `python3 handoff/tools/verify.py T31` passes and a reviewer approves.

## T32 — Advances and recoveries

Depends on: T30
Read first: LLD PAY-03, PAY-04

Steps:
1. Ledger is the only balance source; cap from policy

| Operation | Endpoint | Roles | Step-up | Idempotent |
| --- | --- | --- | --- | --- |
| `listAdvances` | `GET /advances` | SUPER_ADMIN, ADMIN |  |  |
| `giveAdvance` | `POST /advances` | SUPER_ADMIN, ADMIN | yes | yes |
| `adjustAdvance` | `POST /advances/{id}/adjustments` | SUPER_ADMIN, ADMIN | yes | yes |
| `listMyAdvances` | `GET /me/advances` | EMPLOYEE |  |  |
| `listRecoveries` | `GET /expense-recoveries` | SUPER_ADMIN, ADMIN |  |  |
| `createRecovery` | `POST /expense-recoveries` | SUPER_ADMIN, ADMIN | yes | yes |

For every operation also test: success, each forbidden role, invalid input, and replay if idempotent.

Required tests (put the ID in the test name):
- `T32-01` FX-05
- `T32-02` two concurrent runs cannot recover the same money twice
- `T32-03` recovery never makes net negative

Done when `python3 handoff/tools/verify.py T32` passes and a reviewer approves.

## T33 — Exit and final settlement

Depends on: T31, T32
Read first: LLD PPL-04

Steps:
1. Last working date ends placements; refuse if attendance exists after it; block login after that date; settlement claims items once

| Operation | Endpoint | Roles | Step-up | Idempotent |
| --- | --- | --- | --- | --- |
| `exitPerson` | `POST /people/{id}/exit` | SUPER_ADMIN, ADMIN | yes | yes |
| `getSettlement` | `GET /settlements/{id}` | SUPER_ADMIN, ADMIN |  |  |
| `finaliseSettlement` | `POST /settlements/{id}/finalise` | SUPER_ADMIN, ADMIN | yes | yes |
| `paySettlement` | `POST /settlements/{id}/pay` | SUPER_ADMIN, ADMIN | yes | yes |

For every operation also test: success, each forbidden role, invalid input, and replay if idempotent.

Required tests (put the ID in the test name):
- `T33-01` settled day is not paid again by a pay run
- `T33-02` exit before a marked day is refused
- `T33-03` history remains

Done when `python3 handoff/tools/verify.py T33` passes and a reviewer approves.

## T40 — Invoices

Depends on: T24, T15
Read first: integration LLD 3.3; decision N-07

Steps:
1. Server computes all lines from attendance; client sends project, month, kind
2. Number from number_series under row lock

| Operation | Endpoint | Roles | Step-up | Idempotent |
| --- | --- | --- | --- | --- |
| `previewInvoice` | `GET /invoices/preview` | SUPER_ADMIN, ADMIN |  |  |
| `createInvoice` | `POST /invoices` | SUPER_ADMIN, ADMIN | yes | yes |
| `listInvoices` | `GET /invoices` | SUPER_ADMIN, ADMIN, SUPERVISOR, VIEWER |  |  |
| `getInvoice` | `GET /invoices/{id}` | SUPER_ADMIN, ADMIN, SUPERVISOR, VIEWER |  |  |
| `voidInvoice` | `POST /invoices/{id}/void` | SUPER_ADMIN, ADMIN | yes | yes |

For every operation also test: success, each forbidden role, invalid input, and replay if idempotent.

Required tests (put the ID in the test name):
- `T40-01` FX-01 and FX-03 totals
- `T40-02` second regular invoice refused
- `T40-03` late day appears on supplementary only
- `T40-04` parallel creation yields one invoice and no number gap
- `T40-05` internal project cannot be invoiced

Done when `python3 handoff/tools/verify.py T40` passes and a reviewer approves.

## T41 — Payments and credit notes

Depends on: T40
Read first: LLD BILL-03

Steps:
1. Lock invoice row for every money change; release reference on reversal

| Operation | Endpoint | Roles | Step-up | Idempotent |
| --- | --- | --- | --- | --- |
| `listPayments` | `GET /invoices/{id}/payments` | SUPER_ADMIN, ADMIN, SUPERVISOR, VIEWER |  |  |
| `recordPayment` | `POST /invoices/{id}/payments` | SUPER_ADMIN, ADMIN, SUPERVISOR | yes | yes |
| `reversePayment` | `POST /invoices/{id}/payments/{paymentId}/reverse` | SUPER_ADMIN, ADMIN | yes | yes |
| `createCreditNote` | `POST /invoices/{id}/credit-notes` | SUPER_ADMIN, ADMIN | yes | yes |

For every operation also test: success, each forbidden role, invalid input, and replay if idempotent.

Required tests (put the ID in the test name):
- `T41-01` overpayment refused under concurrency
- `T41-02` reference reusable after reversal
- `T41-03` credit note tax equals split of its lines

Done when `python3 handoff/tools/verify.py T41` passes and a reviewer approves.

## T50 — Leave

Depends on: T24, T14
Read first: LLD REQ-02

Steps:
1. Balance is the sum of the ledger

| Operation | Endpoint | Roles | Step-up | Idempotent |
| --- | --- | --- | --- | --- |
| `getLeaveBalances` | `GET /me/leave/balances` | EMPLOYEE |  |  |
| `listLeaveTypes` | `GET /leave-types` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  |  |
| `createLeaveType` | `POST /leave-types` | SUPER_ADMIN, ADMIN |  | yes |
| `updateLeaveType` | `PATCH /leave-types/{id}` | SUPER_ADMIN, ADMIN |  | yes |

For every operation also test: success, each forbidden role, invalid input, and replay if idempotent.

Required tests (put the ID in the test name):
- `T50-01` balance cannot be spent twice concurrently

Done when `python3 handoff/tools/verify.py T50` passes and a reviewer approves.

## T51 — Requests, approvals, timesheets

Depends on: T50, T16, T32
Read first: LLD REQ-01, REQ-03, REQ-04, TIME-05, PAY-06/07

Steps:
1. Effects apply once, inside the decision transaction
2. Profile changes to bank or ID need step-up

| Operation | Endpoint | Roles | Step-up | Idempotent |
| --- | --- | --- | --- | --- |
| `listRequests` | `GET /requests` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE |  |  |
| `createRequest` | `POST /requests` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE |  | yes |
| `getRequest` | `GET /requests/{id}` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE |  |  |
| `addMessage` | `POST /requests/{id}/messages` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE |  | yes |
| `decideRequest` | `POST /requests/{id}/decision` | SUPER_ADMIN, ADMIN, SUPERVISOR |  | yes |
| `cancelRequest` | `POST /requests/{id}/cancel` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE |  | yes |
| `saveTimesheet` | `POST /timesheets` | EMPLOYEE |  | yes |
| `getTimesheet` | `GET /timesheets/{id}` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE |  |  |

For every operation also test: success, each forbidden role, invalid input, and replay if idempotent.

Required tests (put the ID in the test name):
- `T51-01` double approve applies once
- `T51-02` supervisor limited to own team
- `T51-03` approved leave writes attendance with change history
- `T51-04` expense without receipt refused

Done when `python3 handoff/tools/verify.py T51` passes and a reviewer approves.

## T52 — Overview, activity, notifications

Depends on: T40, T30
Read first: LLD OVR-01, PLT-03

Steps:
1. Push carries type and deep link only

| Operation | Endpoint | Roles | Step-up | Idempotent |
| --- | --- | --- | --- | --- |
| `getOverview` | `GET /overview` | SUPER_ADMIN, ADMIN, VIEWER |  |  |
| `listActivity` | `GET /activity` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  |  |
| `commentActivity` | `POST /activity/{id}/comments` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  | yes |
| `listNotifications` | `GET /notifications` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  |  |
| `readNotification` | `POST /notifications/{id}/read` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  |  |
| `readAllNotifications` | `POST /notifications/read-all` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  |  |
| `putPushToken` | `POST /devices/push-token` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  |  |
| `deletePushToken` | `DELETE /devices/push-token` | SUPER_ADMIN, ADMIN, SUPERVISOR, EMPLOYEE, VIEWER |  |  |

For every operation also test: success, each forbidden role, invalid input, and replay if idempotent.

Required tests (put the ID in the test name):
- `T52-01` no amount or personal data in push payload
- `T52-02` user sees only in-scope activity

Done when `python3 handoff/tools/verify.py T52` passes and a reviewer approves.

## W01 — Web: sign-in, people, setup

Depends on: T23, T21
Read first: integration LLD section 4 and 5; CODE_MAP table 4

Steps:
1. Screens: Sign in/out, settings, people, import, clients, projects, roles, placements
2. Server actions call the same service methods; no Prisma in components
3. Delete the replaced legacy routes and calculators
4. Implement loading, empty, error, denied states

Required tests (put the ID in the test name):
- `W01-01` end-to-end happy path per screen
- `W01-02` each forbidden role sees denial
- `W01-03` no money arithmetic outside rules.ts (search output attached)

Done when `python3 handoff/tools/verify.py W01` passes and a reviewer approves.

## W02 — Web: attendance and payroll

Depends on: T25, T33
Read first: integration LLD section 4 and 5; CODE_MAP table 4

Steps:
1. Screens: Attendance, correct day, report, payroll, pay, advances, payslips, exit
2. Server actions call the same service methods; no Prisma in components
3. Delete the replaced legacy routes and calculators
4. Implement loading, empty, error, denied states

Required tests (put the ID in the test name):
- `W02-01` end-to-end happy path per screen
- `W02-02` each forbidden role sees denial
- `W02-03` no money arithmetic outside rules.ts (search output attached)

Done when `python3 handoff/tools/verify.py W02` passes and a reviewer approves.

## W03 — Web: billing and requests

Depends on: T41, T51, T52
Read first: integration LLD section 4 and 5; CODE_MAP table 4

Steps:
1. Screens: Invoices, payments, credit notes, approvals, self-service, policy, leave types, audit
2. Server actions call the same service methods; no Prisma in components
3. Delete the replaced legacy routes and calculators
4. Implement loading, empty, error, denied states

Required tests (put the ID in the test name):
- `W03-01` end-to-end happy path per screen
- `W03-02` each forbidden role sees denial
- `W03-03` no money arithmetic outside rules.ts (search output attached)

Done when `python3 handoff/tools/verify.py W03` passes and a reviewer approves.

## A01 — Android project, generated client, sign in

Depends on: T13
Read first: integration LLD sections 4 and 5; UI prototypes for layout only, not for numbers or rules

Steps:
1. Compose single activity, minSdk 26, client generated from openapi.yaml, Keystore tokens, forced update

Required tests (put the ID in the test name):
- `A01-01` 401 refreshes once then signs out
- `A01-02` build from clean checkout

Done when `python3 handoff/tools/verify.py A01` passes and a reviewer approves.

## A02 — Chat shell, tools, step-up

Depends on: A01, T14
Read first: integration LLD sections 4 and 5; UI prototypes for layout only, not for numbers or rules

Steps:
1. Deterministic router from capabilities, review and result cards, StepUpSheet

Required tests (put the ID in the test name):
- `A02-01` tools match role
- `A02-02` process death keeps pending idempotency key

Done when `python3 handoff/tools/verify.py A02` passes and a reviewer approves.

## A03 — Offline attendance

Depends on: A02, T24
Read first: integration LLD sections 4 and 5; UI prototypes for layout only, not for numbers or rules

Steps:
1. Room roster and queue, WorkManager, partial rejection screen, blocked sign-out with unsent batch

Required tests (put the ID in the test name):
- `A03-01` airplane mode then sync sends once
- `A03-02` retry after lost response does not duplicate
- `A03-03` rejected rows show server value
- `A03-04` sign-out blocked with unsent batch

Done when `python3 handoff/tools/verify.py A03` passes and a reviewer approves.

## A04 — People and setup screens

Depends on: A02, T23, T21
Read first: integration LLD sections 4 and 5; UI prototypes for layout only, not for numbers or rules

Steps:
1. Screens in parity table

Required tests (put the ID in the test name):
- `A04-01` server field errors shown
- `A04-02` viewer is read-only

Done when `python3 handoff/tools/verify.py A04` passes and a reviewer approves.

## A05 — Payroll, advances, exit screens

Depends on: A02, T33
Read first: integration LLD sections 4 and 5; UI prototypes for layout only, not for numbers or rules

Steps:
1. Screens in parity table; no amount calculation on device

Required tests (put the ID in the test name):
- `A05-01` amounts hidden by default
- `A05-02` double tap pays once

Done when `python3 handoff/tools/verify.py A05` passes and a reviewer approves.

## A06 — Billing screens

Depends on: A02, T41
Read first: integration LLD sections 4 and 5; UI prototypes for layout only, not for numbers or rules

Steps:
1. Preview, create, list, record payment

Required tests (put the ID in the test name):
- `A06-01` preview equals created totals

Done when `python3 handoff/tools/verify.py A06` passes and a reviewer approves.

## A07 — Employee self-service and approvals

Depends on: A02, T51
Read first: integration LLD sections 4 and 5; UI prototypes for layout only, not for numbers or rules

Steps:
1. Attendance, payslip, leave, expense with camera, timesheet, queries, profile, approvals

Required tests (put the ID in the test name):
- `A07-01` camera permission denied still allows file pick

Done when `python3 handoff/tools/verify.py A07` passes and a reviewer approves.

## A08 — Activity, push, Hindi, accessibility

Depends on: A07, T52
Read first: integration LLD sections 4 and 5; UI prototypes for layout only, not for numbers or rules

Steps:
1. FCM, deep links, settings, English and Hindi strings

Required tests (put the ID in the test name):
- `A08-01` deep link respects permissions
- `A08-02` largest font and TalkBack pass on main flows

Done when `python3 handoff/tools/verify.py A08` passes and a reviewer approves.

## R01 — Release readiness

Depends on: W01, W02, W03, A03, A05, A06, A08
Read first: DECISIONS.md blocked items

Steps:
1. Run one full month on staging against owner-approved figures
2. Restore a backup into a new database and compare
3. Security and load review
4. Rollback plan
5. No legacy unguarded API route or server action remains (list every one checked)

Required tests (put the ID in the test name):
- `R01-01` month totals match owner-signed sheet
- `R01-02` restore drill passes
- `R01-03` all blocked decisions signed

Done when `python3 handoff/tools/verify.py R01` passes and a reviewer approves.
