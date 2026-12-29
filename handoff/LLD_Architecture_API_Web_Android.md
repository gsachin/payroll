# LLD — Architecture, contracts and Web/Android integration (v0.2 draft)

Dec 27, 2026. Companion to [LLD v2](LLD_Payroll_Android_Extension_v2.md). Data model: [schema.sql](schema.sql). API: [openapi.yaml](openapi.yaml).

## 0. Evidence status

| Item | Status |
| --- | --- |
| Source code | **Not reviewed.** Only the repository front page and README were readable. Statements about current code come from the earlier studies. |
| Database | `schema.sql` is **not executed**. Only table reference order and parentheses were checked by script. |
| API | `openapi.yaml` parses, operation IDs are unique and internal references resolve. No OpenAPI validator or server was run. Field-level contracts are proposals. |
| UX | Derived from the HLD, LLD and UI analysis. Not tested with users or devices. |

## 1. Architecture

A modular monolith: one deployable for web and mobile API, plus one worker. One database, one set of domain services.

```mermaid
flowchart LR
  W[Web: Next.js pages and server actions] --> A[Adapters: auth, validation, DTO masking]
  M[Android: Compose] -->|/api/mobile/v1| A
  A --> D[Domain services]
  D --> R[Repositories]
  R --> P[(PostgreSQL 16)]
  D --> O[Outbox rows]
  O --> K[Worker]
  K --> F[(Private object storage)]
  K --> N[FCM]
```

Proposed server layout:

```text
src/
  server/
    domain/{identity,people,setup,attendance,payroll,billing,requests,files,activity,policy}/
      service.ts  rules.ts  repository.ts  schemas.ts
    platform/{db,auth,idempotency,outbox,audit,errors}
  app/            web pages and server actions (adapters only)
  app/api/mobile/v1/   route handlers (adapters only)
  worker/
```

Module rules: adapters call services, never Prisma. A service writes only its own tables and calls another module through that module's service inside the same transaction. `rules.ts` is pure (no I/O) and holds all money arithmetic. Lint should block imports that break these rules.

Android: `:app`, `:core:{network,database,security,designsystem}`, `:feature:*`. Each feature has UI, ViewModel and repository layers; network DTOs are generated from `openapi.yaml` and mapped to UI models.

## 2. How web and Android stay consistent

1. Zod schemas in each domain module are the source of request validation. `openapi.yaml` is hand-seeded now and should be generated from those schemas once code exists, with a CI diff check.
2. Both channels call the same service method (`x-service` in the contract) and get the same error codes.
3. `GET /me/capabilities` decides which actions both channels show. The server still checks every call.
4. Every mutable record carries `version`. A stale write returns `409 VERSION_CONFLICT` with the current value, whichever channel made the newer change.
5. A change made on one channel emits an outbox event. The other channel refetches on push, screen resume or pull-to-refresh. Push carries only a type and deep link.
6. Android checks `GET /app/config` at start and blocks versions below the minimum.
7. Within v1, only additive API changes are allowed. Clients ignore unknown fields and show unknown status values as "Unknown".

## 3. Core domain flows

### 3.1 State machines

| Entity | Transitions | Guard |
| --- | --- | --- |
| Pay run | DRAFT → LOCKED → PAID; DRAFT or LOCKED → VOID | Lock needs step-up. Void is refused if any line is PAID, and voids all items in the same transaction. |
| Pay line | PENDING → PAID; reversal creates an adjustment | Run must be LOCKED. |
| Invoice | GENERATED → PARTIALLY_PAID → PAID; GENERATED → VOID | Void is refused while payments or credit notes exist. Overdue is derived from due date and balance, not stored. |
| Request | WAITING → APPROVED, RETURNED, REJECTED, ANSWERED, CANCELLED | Effects apply once, in the decision transaction. |
| Settlement | PENDING → FINALISED → PAID; PENDING → CANCELLED | Items are claimed at finalise. |

### 3.2 Pay calculation

Draft: select every payable attendance day with `workDate <= periodEnd` that has no live pay item, so days marked late are picked up. Write a pay item for **every** day considered, including zero-amount ones such as absent. Otherwise a day corrected after lock is paid twice: once by its adjustment and again when the next draft finds it unclaimed. Add pending adjustments, approved reimbursements, recoveries and advance recovery up to the cap. Round each item once, half-up, then sum. Net is never negative: carry the remainder forward. Lock is blocked while expected days are unmarked unless Admin acknowledges them.

### 3.3 Invoicing and later changes

| Situation | Result |
| --- | --- |
| First invoice for project and month | REGULAR invoice |
| Day marked after the invoice | ATTENDANCE line on a SUPPLEMENTARY invoice |
| Billed day increased | ADJUSTMENT line on the next or a supplementary invoice, linked to the original line and the change |
| Billed day reduced | Credit note with tax split |

Outstanding = total − payments + reversals − credit notes. A negative result is a client credit; handling it is an open decision.

### 3.4 Offline attendance

```mermaid
sequenceDiagram
  participant S as Supervisor
  participant A as Android (Room)
  participant API
  S->>A: Mark site, confirm
  A->>A: Save batch with idempotency key, owner user id
  A->>API: POST /attendance/batches (when online)
  API->>API: Scope, placement, date, lock, version checks per row
  API-->>A: accepted[] and rejected[]
  A-->>S: Saved, or rows to review with current values
```

- A retry reuses the same key and body. An edited batch gets a new key.
- `baseVersion: 0` means the row did not exist when the roster was cached.
- Each row runs under a database savepoint, so one constraint failure does not abort the batch.
- A row in a locked pay period returns `PERIOD_LOCKED` unless an Admin submits with step-up. Android cannot do that offline.
- Sign-out with an unsent batch is blocked with "Send now" or an explicit "Discard". A forced logout keeps the encrypted queue for the same user only.
- A refresh response lost on a weak network: the previous token is accepted once within 60 seconds if the new one was never used. Any other reuse revokes the session family.

### 3.5 Step-up

`POST /me/step-up/challenge` returns a nonce bound to action and resource. Android signs it with a Keystore key that requires user authentication (public key registered through `/me/device-keys`); the server verifies and returns a single-use grant. On a session marked `sharedDevice`, biometric is not offered and only the personal PIN works.

## 4. Task parity: Web and Android

Web routes are proposals; map them to existing files once the code is reviewed.

| Task | Web | Android screen | Offline |
| --- | --- | --- | --- |
| Sign in/out | /login | LoginScreen | No |
| Account and settings | /settings | SettingsScreen | No |
| Business overview | /dashboard | OverviewScreen | No |
| Add a person | /people/new | AddPersonScreen | No |
| Import spreadsheet | /people/import | ImportPreviewScreen | No |
| Find a person | /people | FindPersonScreen | No |
| Exit and settlement | /people/[id]/exit | ExitFlow, SettlementScreen | No |
| Archive/delete user | /people/[id] | PersonDetailSheet | No |
| Add a client | /clients/new | AddClientSheet | No |
| Clients and projects | /clients | ClientsProjectsScreen | No |
| Add a project | /projects/new | AddProjectSheet | No |
| Job role and rates | /roles | RoleFormSheet | No |
| Assign people | /placements | AssignPeopleSheet | No |
| Mark attendance | /attendance | MarkAttendanceScreen | **Yes** |
| Correct a day | /attendance/days/[id] | CorrectDaySheet | No |
| Attendance report | /attendance/report | AttendanceReportScreen | No |
| My attendance | /me/attendance | MyAttendanceScreen | No |
| Send timesheet | /me/timesheet | TimesheetScreen | No |
| Payroll summary | /payroll | PayrollSummaryScreen | No |
| Mark salary paid | /payroll/runs/[id] | PayrollRunScreen, MarkPaidReviewScreen | No |
| Give advance | /advances | GiveAdvanceSheet | No |
| My advances | /me/advances | MyAdvancesScreen | No |
| My payslip | /me/payslips | MyPayslipScreen | No |
| Pay question | /requests/new | PayQuestionScreen | No |
| Ask payroll admin | /requests/new | AskPayrollAdminScreen | No |
| Create invoice | /invoices/new | InvoicePreviewScreen | No |
| Invoices | /invoices | InvoicesScreen | No |
| Record client payment | /invoices/[id] | RecordPaymentSheet | No |
| Approve requests | /requests | ApprovalsList, DecisionSheet | No |
| Apply for leave | /me/leave | ApplyLeaveSheet | No |
| Claim expense | /me/expenses | ClaimExpenseSheet | No |
| My details | /me/profile | MyDetailsScreen | No |

Web-only administration in v1 (proposed): policy, leave types, holidays, expense recoveries, organisation details, credit notes and audit log.

## 5. Shared UX contract

Every write follows: form → server preview where money is involved → review → step-up if required → sending → server-confirmed result.

| Response | Web | Android |
| --- | --- | --- |
| `VALIDATION_FAILED` | Field errors | Field errors, keep form values |
| `FORBIDDEN` | Plain denial, refresh capabilities | Same |
| `STEP_UP_REQUIRED` | PIN dialog | StepUpSheet, then retry with same idempotency key |
| `VERSION_CONFLICT` | Show current value, ask to redo | Same, per row for batches |
| `PERIOD_LOCKED` | Offer adjustment path to Admin | Same |
| `DUPLICATE` | Link to existing record | Card opening it |
| Network lost after send | "Result unknown, checking" and retry with same key | Same; never "Nothing changed" |

Each screen defines loading, empty, error (with request ID), denied and offline states. Amounts are hidden by default. Text supports English and Hindi; 48 dp touch targets and large fonts on Android.

## 6. API catalogue

All paths are under `/api/mobile/v1`. Request and response schemas are in `openapi.yaml`.

| Endpoint | Roles | Step-up | Service method |
| --- | --- | --- | --- |
| `GET /app/config` | public |  | `PlatformService` |
| `POST /auth/login` | public |  | `AuthService` |
| `POST /auth/refresh` | public |  | `AuthService` |
| `POST /auth/logout` | all |  | `AuthService` |
| `POST /auth/password/forgot` | public |  | `AuthService` |
| `POST /auth/password/reset` | public |  | `AuthService` |
| `POST /me/password` | all |  | `AuthService` |
| `GET /me` | all |  | `AuthService` |
| `GET /me/capabilities` | all |  | `AccessControl` |
| `PATCH /me/preferences` | all |  | `AuthService` |
| `POST /me/device-keys` | all |  | `StepUpService` |
| `POST /me/step-up/pin` | all |  | `StepUpService` |
| `POST /me/step-up/challenge` | all |  | `StepUpService` |
| `POST /me/step-up/verify` | all |  | `StepUpService` |
| `POST /admin/users/{id}/step-up/reset` | SA, Admin | yes | `StepUpService` |
| `GET /organization` | all |  | `SetupService` |
| `PATCH /organization` | SA, Admin |  | `SetupService` |
| `GET /overview` | SA, Admin, View |  | `OverviewService` |
| `GET /people` | SA, Admin, Sup, View |  | `PeopleService` |
| `POST /people` | SA, Admin |  | `PeopleService` |
| `GET /people/{id}` | SA, Admin, Sup, View |  | `PeopleService` |
| `PATCH /people/{id}` | SA, Admin | yes | `PeopleService` |
| `DELETE /people/{id}` | SA, Admin | yes | `PeopleService` |
| `POST /people/{id}/archive` | SA, Admin | yes | `PeopleService` |
| `POST /people/{id}/exit` | SA, Admin | yes | `PeopleService` |
| `POST /people/import/preview` | SA, Admin |  | `ImportService` |
| `POST /people/import/{batchId}/commit` | SA, Admin |  | `ImportService` |
| `GET /settlements/{id}` | SA, Admin |  | `SettlementService` |
| `POST /settlements/{id}/finalise` | SA, Admin | yes | `SettlementService` |
| `POST /settlements/{id}/pay` | SA, Admin | yes | `SettlementService` |
| `GET /clients` | SA, Admin, View |  | `SetupService` |
| `POST /clients` | SA, Admin |  | `SetupService` |
| `PATCH /clients/{id}` | SA, Admin |  | `SetupService` |
| `GET /projects` | SA, Admin, Sup, View |  | `SetupService` |
| `POST /projects` | SA, Admin |  | `SetupService` |
| `PATCH /projects/{id}` | SA, Admin |  | `SetupService` |
| `GET /roles` | SA, Admin |  | `SetupService` |
| `POST /roles` | SA, Admin |  | `SetupService` |
| `PATCH /roles/{id}` | SA, Admin |  | `SetupService` |
| `GET /placements` | SA, Admin, Sup |  | `SetupService` |
| `POST /placements` | SA, Admin |  | `SetupService` |
| `PATCH /placements/{id}` | SA, Admin |  | `SetupService` |
| `GET /holidays` | all |  | `SetupService` |
| `POST /holidays` | SA, Admin |  | `SetupService` |
| `GET /attendance/roster` | SA, Admin, Sup |  | `AttendanceService` |
| `POST /attendance/batches` | SA, Admin, Sup |  | `AttendanceService` |
| `PATCH /attendance/days/{id}` | SA, Admin, Sup |  | `AttendanceService` |
| `GET /attendance/days/{id}/history` | SA, Admin, Sup |  | `AttendanceService` |
| `GET /attendance/report` | SA, Admin, Sup, View |  | `ReportService` |
| `POST /attendance/report/export` | SA, Admin, Sup, View |  | `ReportService` |
| `GET /me/attendance` | Emp |  | `AttendanceService` |
| `POST /timesheets` | Emp |  | `TimesheetService` |
| `GET /timesheets/{id}` | SA, Admin, Sup, Emp |  | `TimesheetService` |
| `GET /payroll/summary` | SA, Admin, Sup, View |  | `PayrollService` |
| `POST /payroll/export` | SA, Admin, Sup, View |  | `ReportService` |
| `GET /payroll/runs` | SA, Admin |  | `PayrollService` |
| `POST /payroll/runs` | SA, Admin |  | `PayrollService` |
| `GET /payroll/runs/{id}` | SA, Admin |  | `PayrollService` |
| `POST /payroll/runs/{id}/lock` | SA, Admin | yes | `PayrollService` |
| `POST /payroll/runs/{id}/void` | SA, Admin | yes | `PayrollService` |
| `POST /payroll/lines/{id}/pay` | SA, Admin | yes | `PayrollService` |
| `POST /payroll/lines/{id}/reverse` | SA, Admin | yes | `PayrollService` |
| `GET /payroll/adjustments` | SA, Admin |  | `PayrollService` |
| `POST /payroll/adjustments` | SA, Admin | yes | `PayrollService` |
| `GET /me/payslips` | Emp |  | `PayrollService` |
| `GET /me/payslips/{id}` | Emp |  | `PayrollService` |
| `GET /advances` | SA, Admin |  | `AdvanceService` |
| `POST /advances` | SA, Admin | yes | `AdvanceService` |
| `POST /advances/{id}/adjustments` | SA, Admin | yes | `AdvanceService` |
| `GET /me/advances` | Emp |  | `AdvanceService` |
| `GET /requests` | SA, Admin, Sup, Emp |  | `RequestService` |
| `POST /requests` | SA, Admin, Sup, Emp |  | `RequestService` |
| `GET /requests/{id}` | SA, Admin, Sup, Emp |  | `RequestService` |
| `POST /requests/{id}/messages` | SA, Admin, Sup, Emp |  | `RequestService` |
| `POST /requests/{id}/decision` | SA, Admin, Sup |  | `RequestService` |
| `POST /requests/{id}/cancel` | SA, Admin, Sup, Emp |  | `RequestService` |
| `GET /me/leave/balances` | Emp |  | `LeaveService` |
| `GET /leave-types` | all |  | `LeaveService` |
| `POST /leave-types` | SA, Admin |  | `LeaveService` |
| `PATCH /leave-types/{id}` | SA, Admin |  | `LeaveService` |
| `GET /expense-recoveries` | SA, Admin |  | `RecoveryService` |
| `POST /expense-recoveries` | SA, Admin | yes | `RecoveryService` |
| `GET /invoices/preview` | SA, Admin |  | `BillingService` |
| `POST /invoices` | SA, Admin | yes | `BillingService` |
| `GET /invoices` | SA, Admin, Sup, View |  | `BillingService` |
| `GET /invoices/{id}` | SA, Admin, Sup, View |  | `BillingService` |
| `POST /invoices/{id}/void` | SA, Admin | yes | `BillingService` |
| `GET /invoices/{id}/payments` | SA, Admin, Sup, View |  | `BillingService` |
| `POST /invoices/{id}/payments` | SA, Admin, Sup | yes | `BillingService` |
| `POST /invoices/{id}/payments/{paymentId}/reverse` | SA, Admin | yes | `BillingService` |
| `POST /invoices/{id}/credit-notes` | SA, Admin | yes | `BillingService` |
| `POST /files/upload-url` | all |  | `FileService` |
| `POST /files/{id}/finalize` | all |  | `FileService` |
| `POST /files/{id}/download-url` | all |  | `FileService` |
| `GET /activity` | all |  | `ActivityService` |
| `POST /activity/{id}/comments` | all |  | `ActivityService` |
| `GET /notifications` | all |  | `NotificationService` |
| `POST /notifications/{id}/read` | all |  | `NotificationService` |
| `POST /notifications/read-all` | all |  | `NotificationService` |
| `POST /devices/push-token` | all |  | `NotificationService` |
| `DELETE /devices/push-token` | all |  | `NotificationService` |
| `GET /policy` | SA, Admin |  | `PolicyService` |
| `POST /policy` | SA, Admin | yes | `PolicyService` |
| `GET /audit-log` | SA, Admin |  | `AuditService` |

Object-level scope applies on top of roles: employees see only their own records, and Supervisor limits follow LLD §7.1. A role listed here does not grant access to every record.

## 7. Verification before and during build

Code review, still to do:

- [ ] Map `prisma/schema.prisma` models and enums to `schema.sql`.
- [ ] Inventory every API route and server action: auth, validation, service that replaces it.
- [ ] Locate every pay, bill and date calculation and move it into `rules.ts`.
- [ ] Confirm the build, type-check and dependency findings.
- [ ] Map current web pages to section 4.

Schema tests on PostgreSQL 16: migration from empty; overlapping placement (including ended) rejected; attendance outside placement rejected; overlapping pay run rejected; same day paid twice rejected; second REGULAR invoice rejected; payment reference reusable only after reversal; append-only triggers.

Flow tests: one canonical month across payslip, summary, mark-paid, invoice and settlement; late mark after lock and after invoice; lost response on payment; two supervisors marking one site; sign-out with unsent batch.
