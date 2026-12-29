# HLD — Payroll Android Extension

Dec 26, 2026 · Updated Dec 27, 2026 · Status: **Draft v2 for review** (source code not yet reviewed) · Scope: target-state architecture for the Payroll web backend and native Android client

**v2 changes:** adds open decisions (2.5), urgent fixes in Phase 0, and links to the v2 LLD set. Where v1 text and section 2.5 differ, section 2.5 applies.

**Companion documents**
- [Architecture, contracts and Web/Android integration](LLD_Architecture_API_Web_Android.md) · [schema.sql](schema.sql) · [openapi.yaml](openapi.yaml)
- Detailed design: [LLD — Payroll Android Extension.md](LLD_Payroll_Android_Extension_v2.md) (**draft for review**, Dec 27, 2026)
- UI/UX and Android requirements: [Payroll Chat UI UX analysis and Android build requirements.md](Payroll%20Chat%20UI%20UX%20analysis%20and%20Android%20build%20requirements.md)
- Tested findings and data design: [Payroll deep analysis tested findings and data design.md](Payroll%20deep%20analysis%20tested%20findings%20and%20data%20design.md)
- Current-app inventory: [Payroll mobile redesign Phase 1 as-is inventory.md](../Payroll%20mobile%20redesign%20Phase%201%20as-is%20inventory.md)

> This is a **target-state design**, not a description of the current application. Product and delivery decisions and finalized defaults (Dec 27, 2026) are recorded in Section 2.4; some questions remain open (Section 2.5). They replace the open **OD-nn** questions from the earlier draft. The current repository does not yet compile, has no Android project, and still uses SQLite/Float/UTC; see Section 3.5 and Section 9.

## 1. Executive summary

The Android app is an additional client of the payroll domain, not a replacement for the web app. The target architecture separates:

1. **PostgreSQL** as the system of record for people, placements, attendance days, pay runs/lines, invoices/lines/payments, requests, files and audit events.
2. **Backend domain services** that own validation, money calculations, rules, permissions and history; they are called by two channel adapters (web and mobile).
3. **WebApp** (existing Next.js/React application) as an internal admin/operations channel with the same domain services and guards.
4. **Mobile App** (greenfield Kotlin + Jetpack Compose) as a chat-first native client with scoped tools, secure documents, push and offline attendance batches.

The design makes the server authoritative for every amount, status, permission and write confirmation. The mobile app never calls Next.js server actions, never computes payroll/invoice totals, and never stores a clear PIN or an unmasked bank/ID value it is not authorized to see.

## 2. Goals, non-goals and architecture decisions

### 2.1 Goals

- One set of domain rules behind web and Android; no screen-specific pay/billing arithmetic.
- Immutable history: placements end, people are archived, attendance corrections are appended, money is reversed by adjustment.
- Role- and scope-aware reads/writes for Super Admin, Admin, Supervisor, Employee and Viewer, with Supervisor as a first-class database role holding full salary/invoice access (OD-01) and server-verified step-up for sensitive actions.
- Reliable field attendance: cached site roster, idempotent batch submission, per-row server results and conflict handling.
- Server-generated PDFs/CSVs and private receipt storage with scoped access.
- A versioned mobile JSON API (`/api/mobile/v1`) published through OpenAPI and testable against a canonical month fixture.
- Fresh-start PostgreSQL schema and migrations; Q1 confirmed no legacy data, so no data migration or opening-balance conversion is required.

### 2.2 Non-goals (this release)

- Free-form AI/LLM control of money actions; the chat is a deterministic task router over server capabilities (OD-13).
- Offline salary payment, advance, invoice, payment, exit, delete or approval writes (only attendance roster/exception capture is offline-write in the first release; OD-13).
- Replacing the web app with a new UI framework; the web app gets functional fixes and uses the shared domain layer.
- Building a separate `Site` entity in v1; `Project` is the finalized site boundary (R-01). The schema keeps room for future site/team scoping.
- Multi-tenant billing/SaaS packaging; existing `Organization` ownership is retained.
- Migrating legacy SQLite data, creating opening pay runs, or reconciling old/new months: Q1 confirmed no old/production data exists.

### 2.3 Architecture decisions

| Ref | Decision |
| --- | --- |
| AD-01 | PostgreSQL 16+ is the production database; SQLite is development/legacy only. Prisma is retained after a controlled major upgrade. |
| AD-02 | Money is stored and calculated in integer paise (or exact decimal at the DB boundary; exposed as integer minor units in the API). `Float` is prohibited for new money fields. |
| AD-03 | Work date is an IST date-only value; month boundaries and future-date checks use `Asia/Kolkata`; timestamps remain UTC instants. |
| AD-04 | Mobile uses token auth at `/api/mobile/v1`; web keeps its cookie session initially. Both call the same domain services and policy engine. |
| AD-05 | Every confirming mutation accepts an `Idempotency-Key`; server returns the stored original result on replay and per-row results for batches. |
| AD-06 | Pay/bill rules are versioned policy data (`PLT-05`), snapshotted on pay runs/invoices/settlements and returned with every summary. |
| AD-07 | Files are private object-storage objects; downloads use short-lived signed URLs or authenticated streaming after a scope check. |
| AD-08 | Append-only tables (`AttendanceChange`, `RequestEvent`, `AdvanceLedgerEntry`, `ActivityEvent`, payments reversal) replace silent overwrite or delete. |
| AD-09 | Android is Kotlin + Jetpack Compose, single-activity, capability-driven; no HTML/WebView reuse of the prototypes. |
| AD-10 | Mobile API is REST/JSON + OpenAPI 3.1; generated or contract-tested Kotlin client; no server actions. |
| AD-11 | `SUPERVISOR` is a first-class database role with organisation-wide visibility of salary and invoice data; write capabilities are explicit in the server permission matrix and sensitive actions (including client payment recording) are audit-logged. |
| AD-12 | Server-owned `PLT-05` policy applies the confirmed pay/bill rules and is snapshotted on pay runs, invoices and settlements; clients never hard-code fractions, allowances, overtime or GST. |

### 2.4 Confirmed decisions and finalized defaults (Dec 27, 2026)

These answers resolve section 9 of the UI/UX analysis and the delivery questions from the review questionnaire. The `R-01..R-10` configuration/rollout defaults were finalized on Dec 27, 2026 and are listed below; further open items are in Section 2.5. Where monetary policy is involved, the rule is stored and versioned in `PLT-05` and snapshotted on pay runs, invoices and settlements.

**Confirmed decisions**

| ID | Decision | Architecture effect |
| --- | --- | --- |
| OD-01 | `SUPERVISOR` is a first-class database role with full, organisation-wide visibility of salary and invoice data. Existing supervisor flow capabilities remain: mark/correct attendance, approve requests, find person, payroll summary, invoices, ask payroll admin. Unlisted writes (mark paid, give advance, exit, delete) stay denied unless explicitly changed later. | `Role`, `UserScope`, capability matrix, list queries, add-person role options |
| OD-02 | Pay rule: Present = 1, WFH = 1, Half-day = 0.5, Absent/unpaid leave = 0; paid leave or holiday only where policy explicitly configures it; allowances prorated by the same day fraction; overtime disabled. One server rule applies to payslip, summary, mark-paid, FnF and adjustments. | `PLT-05` pay policy, `PAY-01/02/05`, `PPL-04` |
| OD-03 | Billing rule: same day fractions as pay (Present/WFH = 1, Half = 0.5; paid leave/holiday per contract; absent/unpaid = 0). Allowances billable only where the client contract includes them, prorated by the same fraction. GST 18% on subtotal. Contract/rate overrides held as policy/rate data. | `PLT-05` billing policy, `BILL-01/02`, invoice lines |
| OD-04 | Before pay-run lock, authorised Supervisor/Admin may correct with append-only history. After lock, Admin only via adjustment with step-up: unpaid differences go to next pay run; billed differences use credit note/next invoice adjustment. No silent edits. | `TIME-02`, `PAY-02`, `BILL-*`, `AttendanceChange`, `PayAdjustment` |
| OD-05 | Users with history are archived/deactivated, never hard-deleted. Hard delete only for zero-history test accounts. Exit defaults to last working date, ends placements on that date and blocks access afterwards; final documents remain available through secure access; FnF tracked separately. | `PPL-04/05`, sessions, placements |
| OD-06 | Attendance is the source of truth for pay/billing. Timesheet is evidence and may request an attendance change; Supervisor/Admin approval required; approved changes append `AttendanceChange`. | `TIME-05`, Time/Requests |
| OD-07 | Configurable leave types with balances; Supervisor approves own team with Admin override; approved leave writes attendance through a recorded change; only explicitly paid leave types affect payroll; unpaid leave not billed unless contracted. Entitlements/accrual/carry-forward are configuration. | `LeaveType`, `LeaveLedgerEntry`, `REQ-02`, pay/bill policy |
| OD-08 | Reimbursement claims (employee spent, company pays) and recoverable/shared expenses (company recovers from salary/FnF) remain separate records and lines; never netted together. Reimbursement requires approval; recovery derives from approved items, not every attendance day. Payout channel, categories, limits and receipts are configuration. | `ExpenseClaim`, recovery ledger, pay lines, FnF |
| OD-09 | Advance client/project allocation is optional; one outstanding ledger spans all advances; automatic recovery from next pay run with configurable cap (finalized R-06: 25% of gross per run); FnF settles remaining balance; zero interest. | `AdvanceLedgerEntry`, `PAY-03/04/05` |
| OD-10 | Supervisor may record client payments; all payment/reversal actions are audit-logged. Mechanics (finalized R-02): partial payments allowed; overpayment rejected including final settlement; reference unique per client; reversal by compensating payment/credit note; Net 30 default due date unless contract overrides; status life cycle `GENERATED → PARTIALLY_PAID → PAID` plus `VOID`; overdue is derived. | `BILL-02/03`, `InvoicePayment`, audit |
| OD-11 | Android uses device biometric with server-verified hashed PIN fallback; attempts rate-limited and locked; reset via Admin/re-authentication. Step-up gates money movement, payroll finalisation, destructive actions, post-lock corrections and bank/ID changes. Amounts hidden by default behind `Show amounts` (local reveal of server-authorised values); masking/authorisation server-side; all roles see only what the server allows. | `IAM-03`, credentials, sessions, masking |
| OD-12 | v1 languages: English + Hindi. Push + in-app notifications in v1; email optional. Admin-only organisation detail edits. Notification text excludes amounts/PII. Sign-out wipes local chat, cache, offline roster, drafts and tokens. | `IAM-04`, preferences, `PLT-02/03`, Android |
| OD-13 | v1 chat is a fixed capability-driven task router, no LLM. Offline writes limited to authorised attendance capture; cache only roster/draft data; payroll, billing, approvals and documents require network. Conflicts reject changed rows and show current server values. | Mobile architecture, `PLT-01`, API |
| G1 | Deployment topology: long-running Node service; managed PostgreSQL 16 with backups/PITR; private S3-compatible object storage; separate outbox worker; India region; Firebase Cloud Messaging. | Runtime, DB, storage, worker, notifications |
| Q1 | No old/production data exists. Fresh-start PostgreSQL schema with seed/fixture data only; no legacy SQLite migration, opening pay run or old/new reconciliation. | Migration scope |
| Q2 | Accepted baseline: email or mobile number + password login; personal and shared Android devices supported with sign-out wipe; offline-tolerant attendance. Exact user/site counts, email/phone availability, minimum Android version and device/network survey remain sizing inputs. | `IAM-01`, Android |
| Q3 | Android v1 includes billing/invoicing and the Viewer role. Distribution channel and first pilot site remain to be confirmed. | Mobile scope/release |

**Finalized defaults (Dec 27, 2026)**

| Ref | Finalized default | Architecture effect |
| --- | --- | --- |
| R-01 | Project is the site boundary; no separate `Site` entity in v1. Supervisor: organisation-wide salary/invoice read (OD-01), prototype flow capabilities (mark/correct attendance, team approvals, find person, attendance report, payroll summary, invoices, ask payroll admin) plus audited client-payment recording (OD-10); approval scope = placements where the Supervisor is `supervisorId`. Unlisted Supervisor writes stay denied (invoice create/void, role/rate edit, person create/archive/delete/exit, mark paid, advances, policy config, business overview). v1 records one attendance shift per person/date (`shiftNo=1`); `UserScope` remains extensible for future project/team/site isolation. | Role/capability matrix, `UserScope`, list/report scope, placement supervisor |
| R-02 | Default payment term Net 30 (due date = invoice issue date + 30 calendar days) unless project/contract terms override; invoice is shown as overdue (derived, not stored) when past due with balance > 0. Partial payments allowed; overpayment rejected, including at final settlement; payment reference unique per client; credit notes system-numbered sequentially per organisation/financial year (`CN-YYYY-YY-NNNN`), immutable, linked to invoice/line and applied as a reduction; reversal via compensating payment/credit note. | Invoice due date/status, `InvoicePayment` constraints, overdue job |
| R-03 | 4-digit numeric PIN (matches prototype), hashed server-side; lockout after 5 consecutive failed attempts for 15 minutes (or until Admin/re-auth reset); attempt count resets on success/reset; BiometricPrompt preferred with PIN fallback. Values remain versioned policy configuration. | `StepUpCredential`, step-up verify endpoint, Android `PinPad`/`StepUpSheet` |
| R-04 | Leave types are Admin-configured; each new type defaults to zero opening balance, `paid=false` and no accrual/carry-forward until configured. Paid or billable leave applies only where type/contract explicitly enables it; approval writes the ledger and attendance change. | `LeaveType`, `LeaveLedgerEntry`, `REQ-02`, pay/bill policy |
| R-05 | Receipt required for every reimbursement claim; categories and optional per-category/per-claim limits are Admin-configured; reimbursement is paid through the next payroll run by default (or direct bank payout if enabled), including at FnF; never netted with recoverable expenses; recovery only from approved `ExpenseRecovery` items. | `ExpenseClaim`, `ExpenseRecovery`, pay line items, upload rules |
| R-06 | Advance recovery cap defaults to 25% of gross pay per pay run (policy-configurable 0–100%); automatic recovery from the next pay run across a single outstanding ledger; zero interest; no waiver except Admin adjustment with step-up and audit; FnF settles the full remaining balance. | `AdvanceLedgerEntry`, pay-line recovery, `Settlement` |
| R-07 | Push + in-app notifications on by default; email optional and off by default; non-critical event categories user-toggleable while security/account and money-movement confirmations stay on. Notification text excludes amounts/PII. Admin-only editable organisation fields: name, legal name, address/city/state/PIN/country, GSTIN, logo and org settings. | `UserPreference.notificationPrefs`, `Organization`, `PLT-03`, settings |
| R-08 | G1 topology fixed for India region. Separate staging and production provider projects/accounts, managed PostgreSQL 16 with PITR/backups, private S3-compatible bucket, FCM project, domain/TLS and secrets in a secret manager are pre-staging provisioning tasks, not open design choices. | Deployment, secrets, file storage, push, backup/DR |
| R-09 | Baseline email or mobile + password login; personal/shared devices with sign-out wipe; offline-tolerant attendance. Planning floor minSdk 26 (Android 8.0), 390×844 reference layout; user/site counts, email/phone coverage and field-device/network survey are pre-pilot validation inputs that can raise the floor or resize testing. | `IAM-01`, Android build config, pilot sizing/test plan |
| R-10 | Pilot distribution via Play internal/closed testing; production release via Play closed/open track after pilot sign-off; MDM/APK only if the client requires it. First pilot site = the first live client/project onboarded in the pilot, selected by Admin at pilot start; no fixed site is required for design. | Release/signing pipeline, pilot plan |

### 2.5 Open decisions (added in v2)

The statement that no decisions remain is withdrawn. Proposed defaults are used in the v2 schema and contract until confirmed.

| Ref | Question | Proposed default |
| --- | --- | --- |
| N-01 | What earns night allowance? | A night-shift flag on each attendance day |
| N-02 | Weekly offs and holidays | Weekly off per placement, holiday calendar, `WEEKLY_OFF` status |
| N-03 | Unmarked expected days | Block pay-run lock until acknowledged |
| N-04 | Staff without a client project | `INTERNAL` project, never invoiced |
| N-05 | Overtime | Record minutes; calculation stays off until labour advice (affects OD-02) |
| N-06 | PF, ESI, professional tax, TDS, minimum wage | Needs a payroll/labour adviser; only a deduction line type is reserved |
| N-07 | GST invoice content and rounding | CGST+SGST or IGST by place of supply, SAC code, numbered series; accountant to confirm |
| N-08 | Biometric on shared phones | PIN only |
| N-09 | Sign-out with unsent attendance (changes OD-12) | Block, or explicit discard |
| N-10 | May a Supervisor mark sites they do not supervise? | Not decided; R-01 is silent |
| N-11 | Data retention and DPDP obligations | Needs privacy advice |

## 3. Target architecture

### 3.1 Context diagram

```text
┌─────────────────────────┐        ┌─────────────────────────┐
│ Android app              │        │ Existing WebApp          │
│ Kotlin · Compose         │        │ Next.js · React          │
│ chat · offline roster    │        │ operations · admin       │
└───────────┬─────────────┘        └───────────┬─────────────┘
            │ HTTPS JSON /api/mobile/v1        │ cookie session + server actions
            ▼                                  ▼
┌──────────────────────────────────────────────────────────────┐
│ Next.js server (Node runtime)                                │
│  mobile route handlers  │  web server actions/route handlers │
│  auth/BFF adapters      │  shared serializers/masking         │
├──────────────────────────────────────────────────────────────┤
│ Shared domain services (TypeScript)                          │
│  Identity/RBAC/Step-up · People/Setup · Attendance · Payroll  │
│  Billing/Payments · Requests/Approvals · Files · Policy       │
├───────────────────────────┬──────────────────────────────────┤
│ Prisma / PostgreSQL 16+   │  Transactional outbox             │
│  system of record         │  Worker: PDF/CSV, FCM, events     │
└───────────┬───────────────┴───────────────┬──────────────────┘
            │                             │
            ▼                             ▼
   Private S3-compatible storage     Firebase Cloud Messaging
   receipts · payslips · invoices
```

### 3.2 Layer responsibilities

| Layer | Owns | Must not own |
| --- | --- | --- |
| DB | Referential integrity, unique/exclusion constraints, immutable/append-only records, money/date precision, indexes, audit/outbox persistence | Business display strings, role-specific masking, HTTP concerns |
| Backend | Validation, permissions/scope, step-up, policy calculation, transactions, idempotency, events/outbox, masking, signed URLs, API contract | UI layout, device-specific offline state, raw Prisma responses to mobile |
| WebApp | Existing operations screens updated to call shared services; admin settings, approvals inbox, profile/attendance/payroll/invoice screens; server-side rendering and error states | Duplicate pay/bill formulas, direct Prisma writes from components, client-side-only permission checks |
| Mobile App | Native Compose UI, chat task router, offline roster/queue, Keystore token storage, permission prompts, file viewer/share, FCM handling, accessible large-text UI | Salary/invoice calculation, trusted local role, plain PIN, local unmasked bank/ID, server-action calls |

### 3.3 Runtime and deployment shape

- **Deployment decision G1 (confirmed Dec 27):** run a long-running Node service with managed PostgreSQL 16 (backups/PITR), private S3-compatible object storage, a separate outbox worker, India region and Firebase Cloud Messaging (Section 2.4). Provider accounts/projects/credentials are pre-staging provisioning tasks (R-08 finalized). Local SQLite file, local disk uploads and in-process timers are not production options.
- The API and web app can be one deployable in the first phase; the outbox worker should be a separate process or scheduled consumer so push/PDF generation cannot be lost if the request dies.
- All server work is stateless except DB/storage/outbox; file uploads go directly or via a short-lived signed upload flow to private object storage.
- Health/readiness endpoints, structured logs with request IDs and metrics are part of the backend deployable (`PLT-04`).

### 3.4 Current baseline constraints (from feasibility check)

The target design depends on clearing these current-state blockers first:

1. `next build` and `tsc --noEmit` currently fail (`src/app/projects/add/page.tsx` and duplicate `StatCard` declarations).
2. 19 of 21 non-auth API method handlers do not call `auth()`; guards exist only on some server actions/2 routes.
3. SQLite cannot enforce the placement exclusion constraint; money fields are `Float`; dates are timestamp/UTC logic.
4. No mobile token/session/step-up, idempotency, file storage/PDF, push/outbox or Android project exists.
5. Dependency advisories include critical `next`, high `prisma`/`zod`/`xlsx`; no test runner/CI.

### 3.5 Migration posture

- Q1 confirmed there is no old/production data. Start on the PostgreSQL target schema with seed/fixture data only; no SQLite data migration, placement mapping, opening pay run or old/new reconciliation is required.
- Do not migrate tracked local SQLite files (`dev.db`, `prisma/dev.db`); keep them out of deploy artifacts.
- Apply reviewed migrations from an empty database; old `ProjectAssignment*` tables and per-day `PAID` flags are not carried forward. `Placement` and pay-run/lines are the only target model (`Attendance.paymentStatus`/`Advance.autoDeducted` are legacy-only concepts).
- All new routes/features ship behind capability flags; old vulnerable APIs are closed or guarded before mobile goes live. If a hidden deployment with real data is ever found, pause and re-plan migration before cut-over (`PLT-04`).

## 4. Domain and line-item hierarchy

Every line item in this HLD has a matching LLD section (draft) with four clearly separated subsections: **DB · Backend · WebApp · Mobile App**. This HLD remains the current baseline.

### 4.1 Hierarchy tree

```text
Payroll Android Extension
├── 1. Access, Identity and Account (IAM)
│   ├── IAM-01  Sign in, session and sign out
│   ├── IAM-02  Roles, capabilities and scope
│   ├── IAM-03  Step-up verification (PIN/biometric)
│   └── IAM-04  Account and settings
├── 2. Overview and People (OVR/PPL)
│   ├── OVR-01  Business overview
│   ├── PPL-01  Add a person
│   ├── PPL-02  Import a spreadsheet
│   ├── PPL-03  Find a person
│   ├── PPL-04  Exit an employee (including full & final settlement)
│   └── PPL-05  Delete a user (archive-first)
├── 3. Work Setup (SET)
│   ├── SET-01  Add a client
│   ├── SET-02  Clients and projects
│   ├── SET-03  Add a project
│   ├── SET-04  Add a job role and rates
│   └── SET-05  Assign people
├── 4. Time and Attendance (TIME)
│   ├── TIME-01  Mark attendance (online + offline batch)
│   ├── TIME-02  Correct a day
│   ├── TIME-03  Attendance report
│   ├── TIME-04  My attendance
│   └── TIME-05  Send my timesheet
├── 5. Payroll (PAY)
│   ├── PAY-01  Payroll summary
│   ├── PAY-02  Mark salary as paid
│   ├── PAY-03  Give an advance
│   ├── PAY-04  My advances
│   ├── PAY-05  My payslip
│   ├── PAY-06  Question about my pay
│   └── PAY-07  Ask payroll admin
├── 6. Billing (BILL)
│   ├── BILL-01  Create an invoice
│   ├── BILL-02  Invoices
│   └── BILL-03  Record a client payment
├── 7. Requests and Profile (REQ)
│   ├── REQ-01  Approve requests
│   ├── REQ-02  Apply for leave
│   ├── REQ-03  Claim an expense
│   └── REQ-04  My details (profile change request)
└── 8. Platform Services (PLT)
    ├── PLT-01  Idempotency, offline sync and conflict handling
    ├── PLT-02  Files and document generation
    ├── PLT-03  Activity, comments and notifications
    ├── PLT-04  Audit, observability and migration safety
    └── PLT-05  Rule and policy configuration
```

### 4.2 Line-item index and task coverage

The 32 unique prototype tasks map to these items; platform items are engineering line items without a separate prototype screen.

| ID | Line item | Roles | Prototype task / ref | Key decisions |
| --- | --- | --- | --- | --- |
| IAM-01 | Sign in, session and sign out | All | Sign out; F01 | OD-11, OD-12 |
| IAM-02 | Roles, capabilities and scope | All | platform / New | OD-01 |
| IAM-03 | Step-up verification | Gated roles | platform (PIN gates) | OD-11 |
| IAM-04 | Account and settings | Admin, All preferences | Account and settings; F24 | OD-12 |
| OVR-01 | Business overview | Admin, Viewer | Business overview; F02, F03 | OD-01 |
| PPL-01 | Add a person | Admin | Add a person; F05 | OD-01, OD-11 |
| PPL-02 | Import a spreadsheet | Admin | Import a spreadsheet; F06 | — |
| PPL-03 | Find a person | Admin, Supervisor, Viewer | Find a person; F04, F07 | OD-01, OD-11 |
| PPL-04 | Exit an employee + settlement | Admin | Exit an employee; F08, F09 | OD-05, OD-02 |
| PPL-05 | Delete a user (archive-first) | Admin | Delete a user; F04 | OD-05 |
| SET-01 | Add a client | Admin | Add a client; F10 | — |
| SET-02 | Clients and projects | Admin, Viewer | Clients and projects; F10, F11 | OD-01 |
| SET-03 | Add a project | Admin | Add a project; F11 | — |
| SET-04 | Add a job role and rates | Admin | Add a job role and rates; F12 | OD-02, OD-03, OD-08 |
| SET-05 | Assign people | Admin | Assign people; F13 | OD-01, OD-02, OD-03 |
| TIME-01 | Mark attendance | Admin, Supervisor | Mark attendance; F14 | OD-02, OD-03, OD-13 |
| TIME-02 | Correct a day | Admin, Supervisor | Correct a day; F14 | OD-04 |
| TIME-03 | Attendance report | Admin, Supervisor, Viewer | Attendance report; F14 | OD-01 |
| TIME-04 | My attendance | Employee | My attendance; New | OD-02 |
| TIME-05 | Send my timesheet | Employee | Send my timesheet; New | OD-06 |
| PAY-01 | Payroll summary | Admin, Supervisor, Viewer | Payroll summary; F15 | OD-01, OD-02, OD-08, OD-09 |
| PAY-02 | Mark salary as paid | Admin | Mark salary as paid; F16 | OD-02, OD-04, OD-11 |
| PAY-03 | Give an advance | Admin | Give an advance; F17 | OD-09, OD-11 |
| PAY-04 | My advances | Employee | My advances; F17/New | OD-09 |
| PAY-05 | My payslip | Employee | My payslip; New | OD-02, OD-09, OD-11 |
| PAY-06 | Question about my pay | Employee | Question about my pay; New | OD-13 |
| PAY-07 | Ask payroll admin | Supervisor | Ask payroll admin; New | OD-13 |
| BILL-01 | Create an invoice | Admin | Create an invoice; F20 | OD-03, OD-11 |
| BILL-02 | Invoices | Admin, Supervisor, Viewer | Invoices; F21 | OD-01, OD-03 |
| BILL-03 | Record a client payment | Admin, Supervisor | Record a client payment; F22/New | OD-10, OD-11 |
| REQ-01 | Approve requests | Admin, Supervisor | Approve requests; New | OD-01, OD-07, OD-08 |
| REQ-02 | Apply for leave | Employee | Apply for leave; New | OD-07 |
| REQ-03 | Claim an expense | Employee | Claim an expense; New | OD-08 |
| REQ-04 | My details | Employee | My details; F07/New | OD-11 |
| PLT-01 | Idempotency, offline sync, conflicts | All | platform / New | OD-13 |
| PLT-02 | Files and document generation | All | File cards/PDF/CSV | OD-11, OD-12 |
| PLT-03 | Activity, comments, notifications | All | Activity/comments/push | OD-12 |
| PLT-04 | Audit, observability, migration safety | Platform | — | OD-05, Q1 |
| PLT-05 | Rule and policy configuration | Platform | Server-declared rules | OD-02, OD-03, OD-04, OD-08 |

## 5. Logical data architecture

The [LLD](LLD%20-%20Payroll%20Android%20Extension.md) (Section 2) defines columns, indexes and constraints. At HLD level the data is grouped as follows:

| Group | Core records | Main guarantees |
| --- | --- | --- |
| Identity and access | `Organization`, `User`, `UserScope`, `DeviceSession`, `StepUpCredential`, `StepUpGrant`, `UserPreference` | Role includes first-class `SUPERVISOR` with org-wide salary/invoice visibility; capability + scope checks; refresh tokens hashed/revocable; no plain PIN; users archived rather than erased when history exists |
| Work setup | `Client`, `Project`, `JobRole`, `Placement` | Placement is the dated person↔project↔role contract; no overlapping active placements; ended placements remain |
| Time | `AttendanceDay`, `AttendanceChange`, `TimesheetWeek`, `TimesheetDay` | One day per person/date/shift; IST date-only; six statuses incl. Holiday; rates fixed at first marking; corrections append only |
| Payroll | `Advance`, `AdvanceLedgerEntry`, `PayRun`, `PayLine`, `PayLineItem`, `PayAdjustment`, `Settlement` | Pay/bill from immutable lines, not per-day flags; confirmed policy snapshot on each run; money in paise; reversal/adjustment creates a new record; payslip is a snapshot; advances optional client/project and auto-recovered under cap |
| Billing | `Invoice`, `InvoiceLine`, `InvoicePayment` | Server-computed lines/totals; one live invoice per project/period; one live invoice line per attendance day; payments posted/reversed, never edited; statuses partial/paid/void/overdue; Supervisor payment recording audited |
| Requests | `Request`, `RequestEvent`, `RequestMessage`, typed details (`LeaveRequestDetail`, `ExpenseClaim`, `ProfileChangeDetail`, timesheet link), `LeaveType`, `LeaveLedgerEntry` | Shared state machine + immutable events; leave/expense/profile effects applied only on authorized approval |
| Platform | `FileObject`, `IdempotencyKey`, `PolicyConfig`, `ActivityEvent`, `ActivityComment`, `Notification`, `PushToken`, `OutboxEvent`, `SecurityAuditLog` | Private files; replay-safe writes; versioned policy snapshots (OD-02/03/04/08); append-only activity and audit; push+in-app in v1, no amounts/PII in notifications; retryable async delivery |

**Key invariants (detailed in LLD §2.7):** no placement overlap; one attendance day per person/date/shift; one live invoice line per attendance day; one live invoice per project and billing period; restrict FK deletes on history; integer paise; `workDate` date-only; unique idempotency key per actor/action; no access-token claims trusted without server permission/scope evaluation.

## 6. API, event and offline architecture

### 6.1 Mobile API contract

- Base path: `/api/mobile/v1`; OpenAPI 3.1 is the source of truth; Kotlin client generated or contract-tested against it.
- Every response uses the standard envelope (`data`, `meta`/pagination, `error`, `requestId`); money uses minor-unit paise strings/numbers per contract; dates use ISO-8601 UTC instants and `YYYY-MM-DD` for work dates.
- Auth: `POST /auth/login` accepts email or mobile number + password (Q2 baseline) and returns a short-lived access token + rotating opaque refresh session; `POST /auth/refresh`; `POST /auth/logout`; server loads role/employment/status and scopes from DB each request (not trusted from token claims).
- `GET /me/capabilities` returns capabilities, allowed scopes, policy/rule versions and gated-action metadata; this drives the Mobile Tools sheet and denied responses.
- All mutations accept `Idempotency-Key`; batch endpoints return `accepted[]` + `rejected[]` with reasons/current values. Sensitive writes also require a valid action-bound step-up grant (biometric or server-verified PIN per OD-11).
- Server-side masking/authorization: mobile never receives unmasked bank/ID fields unless policy authorizes them; `Show amounts` only toggles local reveal of data already authorized.
- Standard status codes: 400 validation, 401 unauthenticated, 403 forbidden/scope, 404 not visible/not found, 409 conflict/duplicate, 412 version/precondition, 422 business rule, 429 rate limit, 500 with requestId.

### 6.2 Web channel

Keep the existing Next.js routes/server actions as transport adapters, but move business rules into shared domain services. Web pages use server components/actions calling those services with the same capability checks and masked DTOs. Existing client-only checks and unprotected API routes are not an authorization boundary. No browser-computed invoice/payroll totals.

### 6.3 Attendance offline flow

```text
Authorised supervisor/Admin opens site roster (online, cached for date/scope)
  -> Room caches placements/status/version and pending batch
  -> sets exceptions + confirms
  -> WorkManager sends POST /attendance/batches with one Idempotency-Key
  -> server transaction + per-row validation + conflict check
  -> Draft -> Sending -> Saved / Partial (rejected rows shown with current values)
  -> pending queue cleared only after confirmed response/result
```

Cached data is limited to roster names/IDs/status options for authorized sites; cleared on sign-out. Conflict rule: reject changed rows with current server status rather than overwriting silently.

### 6.4 File and notification flow

- File bytes live in private object storage; DB stores metadata/owner/entity/scope/checksum. Upload = signed/multipart scoped flow + finalize; download = permission check + short-lived signed URL or authenticated stream.
- Payroll/invoice/settlement PDFs and CSV exports are generated by the worker from immutable snapshots; each output stores source version/snapshot reference (`FileObject`).
- Domain writes emit `OutboxEvent` in the same transaction; worker fans out `ActivityEvent`, `Notification`, FCM push and document jobs with retries/backoff.
- Notification delivery (OD-12): FCM push + in-app in v1; email optional; notification text excludes salary amounts, bank/ID and other PII. Templates deep-link to the relevant task/thread and respect user preferences. Sign-out clears local notification/cache data.

## 7. Security and privacy architecture

- **Identity:** email or mobile number + password login; password hashing retained (`bcryptjs` or maintained equivalent); password reset/invite flow; MFA/step-up as OD-11; generic login failure; login/step-up rate limiting and lockout; never seed demo credentials into production.
- **Authorization:** capability matrix × role × organization × resource scope. `SUPERVISOR` has organisation-wide salary and invoice visibility (OD-01) and may record client payments with audit (OD-10); finalized R-01 caps Supervisor writes at the listed flows and audited payment recording; approvals use placements where the Supervisor is `supervisorId`; project is the site boundary in v1. Employee is self-only; Viewer is org read-only. Enforced in domain services and at query scope; 403 responses carry stable codes/messages; sensitive reads/writes/payment actions are audit-logged.
- **Step-up:** action-bound short-lived grant verified server-side; Android uses BiometricPrompt with server-verified hashed PIN fallback; attempts rate-limited/locked; Admin/re-auth reset (OD-11). Step-up gates money movement, payroll finalisation, destructive actions, post-lock corrections and bank/ID changes; finalized R-03 sets a 4-digit numeric PIN and a 5-attempt/15-minute lockout (policy-configurable).
- **Data exposure:** server masks bank/ID/mobile per role/policy; mobile receives only authorised amounts and `Show amounts` is a local reveal defaulting to hidden and resetting on sign-out; no unmasked sensitive fields in logs/notifications/crash reports; encrypted transport; private storage; avoid caching sensitive rosters/financial data beyond policy; clear caches/tokens on sign-out/shared-device logout.
- **Auditability:** `ActivityEvent`/`SecurityAuditLog` for sensitive reads/downloads/writes; request IDs; correlation IDs for async jobs; retention/legal policy decided by org.
- **Android hardening:** Keystore-backed keys/tokens, optional `FLAG_SECURE` for payroll screens, screenshot/task-switcher privacy for PII, no plaintext PIN, redacted crash reporting, Play Integrity optional based on risk policy.
- **Secrets:** `AUTH_SECRET`, DB/storage/FCM credentials via environment/secret manager; no `.env` or real credentials committed; lockfile pinned for release.

## 8. Reliability, performance and observability

- **Transactions:** domain write + history/outbox in one PostgreSQL transaction; unique constraints make retries safe. Batch attendance validates per row within a transaction boundary and reports every rejected row.
- **Idempotency:** one key per confirmed mobile action; stored result replay; conflict if same key with a different request hash; client never reports saved before server response.
- **Performance:** cursor pagination; indexes on org/scope/date/status/foreign keys; avoid N+1 via select/include limits; reports stream/aggregate on server; cache only safe read-only summaries with timestamps, never authoritative balance/paid status.
- **Worker:** outbox retries with backoff/dead-letter visibility; PDF generation timeouts/size limits; FCM invalid-token cleanup; reconciliation job for stuck jobs.
- **Observability:** structured JSON logs with request/job IDs + actor/org (no PII), error reporting, metrics for API latency/errors, attendance batch reject rate, outbox lag, file failures, notification failures, DB locks; health/readiness; alerting thresholds set at pilot.
- **Backup/DR:** managed PostgreSQL 16 PITR/backups, object storage versioning/retention, restore drill before pilot; schema migration rollback plan (no legacy data migration per Q1).

## 9. Delivery architecture and gates

| Phase | Scope | Line items | Exit gate |
| --- | --- | --- | --- |
| 0. Baseline repair and stop-loss | If the current app is deployed anywhere: guard all API routes, stop user deletion erasing attendance, keep assignment links on exit, stop re-pricing on save, reject duplicate invoices, rotate published demo passwords. Then: Fix 4 compile files; Next ≥16.5.3; Zod ≥4.6.7; remove/isolate xlsx/unused deps; CI/audit/lint; `.gitignore`; remove demo credentials from prod | prerequisite | Clean `npm ci`, `tsc`, `next build`, lint, tests, no unresolved critical/high with available fix |
| 1. Foundation | PostgreSQL 16 + Prisma upgrade/migrations from empty; `PLT-05` policy config with confirmed OD-02/03 rules; `IAM-01/02/03` auth/RBAC/step-up incl. `SUPERVISOR`; envelope/idempotency/OpenAPI; storage/outbox skeleton | `PLT-01/02/04/05`, `IAM-*` | Contract tests; migrations replay from empty; Postgres constraints tested; Android auth/one idempotent call proof |
| 2. Work setup + people + attendance | `SET-*`, `PPL-*` (except maybe settlement details), `OVR-01`, `TIME-01..04`, `PLT-01` offline batch; Web admin updates | `SET-*`, `PPL-01..05`, `OVR-01`, `TIME-01..04` | Canonical attendance fixture; offline queue/conflict tests; role/scope matrix green |
| 3. Payroll and files | `PLT-02`, `PAY-01..05`, `PAY-02` reversal/adjustment, `PPL-04` settlement final | `PAY-*`, `PLT-02` | Pay policy fixture matches payslip/summary/mark-paid/FnF; PDFs from snapshots; no double pay |
| 4. Billing and payments | `BILL-01..03`, enterprise payment reversal; outstanding states | `BILL-*` | Invoice preview=stored lines=PDF; duplicate guard; payment ledger matches balances |
| 5. Requests, queries, activity and push | `REQ-01..04`, `PAY-06/07`, `TIME-05`, `PLT-03` | `REQ-*`, `PAY-06/07`, `TIME-05`, `PLT-03` | Approval routing/side effects tested; threads/notifications/deep links tested |
| 6. Pilot | One pilot month validated against canonical fixture and confirmed policy; backup/restore; accessibility/load/security review; verify finalized R-01..R-10 defaults and provisioning | all | Confirmed decisions and finalized defaults implemented; provider provisioning complete; pilot month validated; rollout/rollback plan approved |

Dependency critical path: **baseline repair → deploy G1 (PostgreSQL/storage/worker provisioning) → auth/RBAC/step-up → schema + confirmed policy implementation → OpenAPI/idempotency → backend slices → Android waves**. Android screen work should not start against unstable endpoints; OD-02/03 rules are confirmed in Section 2.4 and must be implemented in the shared policy before pay/billing UI. Android foundation (auth shell/one proof) can start once the Phase 1 contract is frozen.

## 10. Risks and mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Current build/security baseline remains broken | No deployable API; insecure pilot | Phase 0 as hard gate; CI; upgrade Next/Zod; remove xlsx path |
| Policy/screen drift or unrecorded configuration exceptions | Wrong payslips/invoices; rework | `PLT-05` policy snapshots implement confirmed OD-02/03/04/08/09 rules and finalized R-01..R-07 defaults; canonical fixture tests |
| SQLite/Float/UTC carried into production | Data loss/lock contention/rounding errors | Fresh PostgreSQL 16 schema, integer paise, IST date-only work dates, constraints and serialization tests (no legacy data to convert, Q1) |
| Supervisor's broad salary/invoice visibility misused | Privacy incident | `SUPERVISOR` is explicit DB role; server capability checks; audit all sensitive reads and payment actions; step-up; review scope if policy changes (OD-01, OD-10) |
| Offline attendance duplicates or overwrites | Wrong pay/bill, supervisor distrust | Idempotent batch + version/conflict rules; Android Room/WorkManager tests; partial results UI |
| Sensitive data overexposure | Privacy/security incident | Server-side masking/RBAC/scope; signed URLs; step-up; hidden-by-default amounts; logs/crash redaction; security review |
| Scope creep in chat/approvals | Slow delivery; ambiguous UX | Deterministic capability-driven chat (OD-13); shared request engine; feature flags per wave |
| Hidden legacy data discovered after start | Rework/cut-over risk | Q1 confirms no old/production data; verify no hidden deployment before launch; if found, pause and apply review-list migration |
| Provider accounts/credentials not provisioned for G1 | Delayed staging/pilot | Provision managed PostgreSQL 16, private object storage, FCM project and India-region Node host early (R-08 finalized provisioning task) |

## 11. What this HLD fixes as boundaries

- **DB** is the authority for integrity/history and exact money/dates; it does not decide UI labels or role-specific masking.
- **Backend** is the authority for calculations, permissions, workflows, idempotency, events and file access.
- **WebApp** remains the operational web surface and shares backend services; it is not a separate calculation engine.
- **Mobile App** is the native field/self-service surface built against `/api/mobile/v1`; it owns only presentation, deterministic chat routing, offline draft/roster and secure device storage.

The [LLD](LLD%20-%20Payroll%20Android%20Extension.md) (draft) translates each line item into exact tables, endpoints, web surfaces and Android components/screens, with finalized `R-01..R-10` defaults and assumptions explicitly flagged.
