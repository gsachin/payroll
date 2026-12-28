# Payroll mobile redesign: Phase 1 as-is inventory

Dec 25, 2026 · @Sachin

## Executive summary

The repository is a workforce-billing admin web app, not yet a payroll system with submit, approve and pay steps. The mobile design cannot safely start on top of the current API.

- **Open data and writes.** Most API routes need no login. Anonymous requests read bank and ID numbers and created advances and invoices (run).
- **No approval workflow.** There are no submit, approve, reject, lock, disburse or reverse states. The one money action marks attendance rows `PAID`.
- **No employee self-service.** The employee dashboard shows fixed placeholder counts, and there is no payslip.
- **Figures disagree.** Payroll, settlement and invoice screens calculate the same attendance differently. Several headline totals are typed into the code.
- **Data loss.** Deleting a user also deletes every attendance record that user marked (run).

**Access:** confirmed. Repository `gsachin/payroll`, branch `main`, commit `7c2a502a2ae6632c14aeb074af7a6775dacf155c`, 204 tracked files.

**Read coverage.** Read in full or nearly so: schema, auth, all API routes, server actions and feature services, payroll, settlement and attendance logic. Read by targeted search or excerpt: most list, form and layout components. Not read: `package-lock.json` (checked only for registry URLs), migration SQL (executed, not reviewed), `packages/tsconfig/*`, lint and build config, images, `skills-lock.json`, `scripts/create_test_employee.js`, `tmp-debug-project.mjs`, `tmp-findfirst.js`, most of `tmp-query.js`.

**How things were run.** A scratch copy with a new database and made-up records, on a local dev server. Prisma’s native engine could not be downloaded here, so I used Prisma’s `better-sqlite3` adapter with migration SQL applied directly. Database behaviour (concurrency, dates, errors) should be re-checked on the native engine. No browser clicks were run. The repository has no tests.

**Evidence labels.** CONFIRMED = read in code at the cited line. CONFIRMED·RUN = also executed. INFERRED = reasoned from code. NOT IN REPO = searched and not found. Paths are under `src/` unless they start with `prisma/`.

## Stack and architecture

A single Next.js app holds the screens and the server code, over SQLite.

| Layer | As built | Evidence (CONFIRMED) |
| --- | --- | --- |
| Frontend | Next.js 16.2.12 App Router, React 19.2.4, Tailwind 4 | `package.json` dependencies |
| Routing | File routes under `app/`; 29 pages | `app/**/page.tsx` |
| State | Component `useState` plus `fetch`; no shared store | `components/payroll/PayrollManagementScreen.tsx:41-105` |
| Auth | NextAuth v5 beta, email and password, bcrypt | `lib/auth.ts:10-47` |
| Session | JWT holding id, role, organization; not re-read from database | `lib/auth.config.ts:20, 64-79` |
| Route gate | Matcher covers `/login`, `/dashboard/:path*` only | `middleware.ts:6-8` `config.matcher` |
| Server logic | 16 route files and 19 server actions; some pages query Prisma directly | `app/api/**`, `features/*/actions.ts` |
| Database | Prisma 6 on SQLite; money and rates stored as `Float` | `prisma/schema.prisma:5-8, 114-175` |

**Database (11 models).** `Organization`, `User` (holds employee, pay, bank and ID fields), `Client`, `Project`, `JobRole` (rates), `ProjectAssignment`, `ProjectAssignmentEmployee`, `Attendance` (one row per employee per day, with a rate snapshot), `Advance`, `Invoice`, `EmployeeAuditLog` (`prisma/schema.prisma:10-344`). There is no payroll run, payment, payslip, expense, leave request or timesheet table (NOT IN REPO: searched the schema for `Payroll|Payment|Leave|Expense|Timesheet`).

**Jobs.** NOT IN REPO: no cron, queue or worker files (searched tracked names for `cron|job|worker|queue`; the only hit is the job-role migration).

**Export and print paths** (all built in the browser):

| Output | Source |
| --- | --- |
| Payroll CSV | `components/payroll/PayrollManagementScreen.tsx:120-141` `exportPayroll` |
| Advances CSV | `components/payroll/Advances.tsx:332-357` `exportAdvances` |
| Attendance CSV | `components/attendance/AttendanceManagementPanel.tsx` `exportRows` |
| Invoices CSV | `components/invoices/InvoicesDashboard.tsx:145-167` `exportInvoices` |
| Payments CSV (sample data) | `components/invoices/Payments.tsx:180-200` `exportPayments` |
| Employees XLSX, including ID and bank columns | `components/users/UserManagementPanel.tsx:725-838` `handleDownloadEmployees` |
| Settlement “Download PDF” = browser print | `components/employees/profile/FnfTab.tsx:79` |
| Client “Print Profile” = browser print | `components/clients/ClientProfile.tsx:72` |

The payroll, advances and invoices CSVs join values with commas and no quoting. Payroll amounts carry thousands separators (`8,800`), so those columns split (CONFIRMED, `PayrollManagementScreen.tsx:121-135`, `app/api/payroll/route.ts:15-17`).

## Roles and permissions

Roles are enforced mostly on screens, barely on the API and not at all by the database.

The four roles are `SUPER_ADMIN`, `ADMIN`, `EMPLOYEE` and `VIEW_ONLY_ADMIN` (`prisma/schema.prisma:176-181`). There is no approver or finance role.

| Capability | UI says | Server enforces | Gap |
| --- | --- | --- | --- |
| Dashboards under `/dashboard/{super-admin,admin,employee,view-only}` | Own role | Middleware redirect, `lib/auth.config.ts:46-60` | None found |
| Payroll, invoices, clients, projects, roles, assignments | Nav shows SUPER\_ADMIN, ADMIN (`components/DashboardShell.tsx:33-276`) | Login only on many pages | **UI only.** EMPLOYEE opened payroll, invoices, roles and a client profile list (RUN, HTTP 200) |
| Read users, employees, payroll, advances, clients, projects, roles, assignments, invoices | Admin screens | **Nothing** | **Anonymous read** (RUN) |
| Create advance, invoice, client, job role, assignment; edit or delete role | Admin screens | **Nothing** | **Anonymous write** (RUN) |
| Mark payment; record exit | Admin | Login, role, and own organization for ADMIN: `app/api/payroll/payments/route.ts:7-52`, `app/api/employees/[id]/exit/route.ts:26-64` | Checks present |
| Mark and edit attendance | Admin | `requireRole`, `features/attendance/actions.ts:102-177` | Organization checked in service |
| Read daily sheet or report | Admin | Login only, `actions.ts:65-96, 191-207` | EMPLOYEE or VIEW\_ONLY actor is not organization-scoped (RUN at service level) |
| Employee and user management | Nav also shows Employees to ADMIN | `requireSuperAdmin` | ADMIN is redirected: link is dead |
| Create client or project (server action) | Admin pages | No check: `features/clients/actions.ts:8-35`, `features/projects/actions.ts:27-87` | INFERRED callable without role; not executed |

**Related findings**

- A demoted ADMIN kept payment rights with the old cookie (RUN: request passed the role check and reached the “already paid” reply).
- Login ignores `employmentStatus`, so exited staff can still sign in (CONFIRMED, `lib/auth.ts:19-43`).
- Payroll, advances and invoice reads are not filtered by organization. ADMIN saw another organization’s payroll row (RUN).
- `/api/google-sheet` needs no login and fetches any host whose path looks like a sheet. It returned data from a local service (RUN; `app/api/google-sheet/route.ts:37-96`). No screen calls it.
- `LoginForm` passes `callbackUrl` straight to `router.push` (`components/LoginForm.tsx:10, 35`): INFERRED open redirect.
- The login page and README print demo credentials (`app/login/page.tsx:6-18`).
- `prisma/dev.db` is committed with 12 user rows, including password hashes and filled ID-number fields (counted only; values not read). Treat as real until you confirm otherwise.

## API and server actions

No endpoint accepts an idempotency key, and only the two employee-list endpoints paginate.

Auth: **none** = anonymous; **login**, **role** = checked in the handler. Paths are `app/api/<path>/route.ts`.

| # | Method and path | Input → output | Errors | Auth | Repeat / paging |
| --- | --- | --- | --- | --- | --- |
| 1 | GET, POST `auth/[...nextauth]` | NextAuth handlers | Library | Library | n/a |
| 2 | GET `users` | cursor, limit 25-250 → full profiles incl. bank, ID | Unhandled | **none** | Cursor |
| 3 | GET `employees` | cursor, limit → employee list incl. ID numbers | Unhandled | **none** | Cursor |
| 4 | POST `employees/{id}/exit` | lastWorkingDate, reason, notes ≤500 → status | 400, 401, 403, 404, 409, 500 | role + org | 409 on repeat (RUN); no paging |
| 5 | GET `clients` | → all clients | Unhandled | **none** | No paging |
| 6 | POST `clients` | raw body to database | Unhandled | **none** | Duplicates |
| 7 | GET `projects` | → all projects | Unhandled | **none** | No paging |
| 8 | POST `projects/{id}/assignments` | employeeIds, role, dates, overrides | 400, 404, 500 | **none** | Duplicates |
| 9 | GET `assignments` | → all assignments | 500 | **none** | No paging |
| 10 | GET `roles` | → all job roles | Unhandled | **none** | No paging |
| 11 | POST `roles` | raw body | Unhandled | **none** | Unique code only |
| 12 | GET `roles/{id}` | → role | **Always fails** | **none** | n/a |
| 13 | PUT `roles/{id}` | raw body | **500 (RUN)** | **none** | n/a |
| 14 | DELETE `roles/{id}` | → ok | **500 (RUN)** | **none** | n/a |
| 15 | GET `advances` | → all advances with mobile numbers | 500 | **none** | No paging |
| 16 | POST `advances` | client, project, employeeIds, date, amount>0, reason, notes | 400, 500 | **none** | **Duplicates (RUN)** |
| 17 | GET `payroll` | month (default `2026-05`) → rows | 500 | **none** | No paging |
| 18 | POST `payroll/payments` | employeeId, month → counts | 400, 401, 403, 404, 409, 500 | role + org | Second call 409 (RUN) |
| 19 | GET `invoices` | month → invoices | 500 | **none** | No paging |
| 20 | POST `invoices` | ids, period, **client-supplied amounts** | 400, 500 | **none** | Duplicates; accepted total of −5 (RUN) |
| 21 | GET `invoices/summary` | month, client, project → totals | 500 | **none** | No paging |
| 22 | POST `google-sheet` | url → rows | 400 | **none** | n/a |

That is 22 rows for 23 route handlers: row 1 covers two.

Rows 12-14 fail because `params` is not awaited (`app/api/roles/[id]/route.ts:4-21`). PUT and DELETE were run; GET is INFERRED from the same line. The screens ignore the response, so role edit and delete appear to work and do nothing (`components/roles/RoleForm.tsx`, `RoleManagementList.tsx` delete button).

**Server actions (19)**, returning `{success, data | error, fieldErrors}`:

| File under `features/` | Actions | Auth |
| --- | --- | --- |
| `attendance/actions.ts` (7) | getAttendance, getDailyAttendance, getAttendanceReport | login |
|  | markAttendance, bulkAttendance, saveDailyAttendance, editAttendance | SUPER\_ADMIN, ADMIN |
| `employees/actions.ts` (6) | getEmployees, getOrganizationOptions, getEmployeeAuditLog, create, update, delete | SUPER\_ADMIN |
| `users/actions.ts` (4) | getUsers, create, update, delete | SUPER\_ADMIN |
| `clients/actions.ts`, `projects/actions.ts` (2) | createClient, createProject | **none** |

Bulk attendance silently skips rows it will not save and still reports success (`features/attendance/service.ts:324-332`; RUN). There is also a logout action (`components/logout-action.ts`).

## Feature catalog

There are 24 capabilities; several are screens without working actions. None has a distinct permission-denied state: denial is a redirect, an error toast, or nothing.

### Access and people

**F01 Sign in and out.** `/login`. Email and password required. Failure shows a message. Redirects by role. No lockout, rate limit, MFA or password reset (NOT IN REPO: searched `rate.?limit|mfa|otp|reset`). `components/LoginForm.tsx`, `lib/auth.ts:19-43`.

**F02 Role home pages.** ADMIN, EMPLOYEE and VIEW\_ONLY show hardcoded counts such as “Open tasks” (`app/dashboard/employee/page.tsx:34-36`). Loading spinner only.

**F03 Super-admin reports.** User counts, six-month attendance ring, workforce by project, invoice totals by client, recent invoices and assignments, month picker, refresh. Empty states exist. `app/dashboard/super-admin/page.tsx`.

**F04 Employee and user list.** `/dashboard/super-admin/employees`. Search, client and project filters, virtual scroll, export. Delete asks `window.confirm` then removes permanently. `components/users/UserManagementPanel.tsx:1405-1420`.

**F05 Add or edit employee.** Seven steps. Required: name, email, role, mobile; then job and address fields (`components/employees/AddEmployeeScreen.tsx` `requiredFieldsByStep`). Server also needs 12-digit Aadhaar, PAN pattern, gender, date of birth (`features/employees/schemas.ts:64-101`). Writes an audit row. Problems:

- Documents, Bank Details and Emergency Contact steps are placeholders with no inputs.
- Edit fills Daily Wage from `labourRate`, default 0 (`app/dashboard/super-admin/employees/add/page.tsx:91`). Saving can overwrite the daily wage with 0 (INFERRED).
- Edit maps status `AVAILABLE`/`ASSIGNED` to `ACTIVE` (same file, line 99).
- ADMIN needs a password, but the screen sends none, so creating one fails (INFERRED).

**F06 Spreadsheet import.** XLSX upload, matched by employee code then email; creates or updates row by row, with per-row errors and no preview. `UserManagementPanel.tsx:694-1200`.

**F07 Employee profile.** Ten tabs: overview, personal, employment, assignment, attendance, payroll, expenses, documents (bank and ID shown unmasked), notes (always empty), settlement. SUPER\_ADMIN only. `components/employees/profile/`.

**F08 Employee exit.** Date, reason (5 values), notes. Sets `INACTIVE` at once, even for a future date, and deletes all assignment links. No undo. Audited. `app/api/employees/[id]/exit/route.ts:25-105`.

**F09 Full and final settlement.** Read-only calculation after exit. “Generate” only refreshes; “Mark as Settled” is disabled; status is always “Pending Settlement”. `components/payroll/FullAndFinal.tsx:95-338`.

### Work setup

**F10 Clients.** List, search, filters, add form (required: name, business type, industry, contact, phone, email, address), profile with tabs, print. No edit or delete found. `features/clients/schemas.ts:3-23`.

**F11 Projects.** List, filters, add form (dates, pin code, address required); status `PLANNING|ACTIVE|COMPLETED|ON_HOLD|CANCELLED`; code auto-generated. No transition or edit found. Export button has no handler. `features/projects/`.

**F12 Job roles and rates.** Bill, cost and allowance rates. Create works; edit and delete fail (API rows 13-14).

**F13 Assignments.** Assign employees to a project with role, supervisor, dates, allocation, rate overrides, status `ACTIVE|INACTIVE|COMPLETED`. Failures only reach the console. The project panel does not check the response and sends no job role (`components/projects/AssignEmployeesPanel.tsx:63-80`). “Edit Assignment” opens the add page, which ignores the id, so saving creates another (`components/assignments/AssignmentActionsMenu.tsx:86`).

### Time, pay and billing

**F14 Attendance.** Daily sheet with six statuses and remarks ≤240. Editable only with both client and project selected. Upsert per employee and date; future dates allowed; no lock or approval. Loading, empty and error states exist. Employees get only a “view-only” notice. `components/attendance/AttendanceManagementPanel.tsx`, `features/attendance/service.ts:299-377`.

Two further gaps in the daily sheet:

- **Organization override.** A caller-supplied `organizationId` replaces the Admin’s own organization filter, so an Admin can request another organization’s sheet (CONFIRMED, `features/attendance/service.ts:145-151`, `actions.ts:68-92`; not executed with an Admin actor).
- **Search fails.** The name and email search uses `mode: "insensitive"`, which threw on SQLite (CONFIRMED·RUN at service level, `features/attendance/service.ts:153-158`). The employee list service uses the same filter (`features/employees/service.ts:138-141`, read only).

**F15 Payroll summary.** Month (last 3), client, project, status filters; per-row details; CSV. `Process Payroll` and `Bulk Payment` only show alerts. Four headline cards are typed-in numbers and paging is decorative (`components/payroll/Dashboard.tsx:184-217, 228-260, 366-415`). A failed HTTP response is silently ignored, leaving an empty or stale list (`PayrollManagementScreen.tsx:64-70`).

**F16 Mark payment.** Row menu, **no confirmation**, no amount, no reference. Marks `PRESENT` days `null → PAID` through today. No reversal. Button locks while saving; server rejects a full repeat. `PayrollRowActionsMenu.tsx:28-53`, `app/api/payroll/payments/route.ts`.

**F17 Advances.** List, search, filters, CSV; add one amount to many employees. Month is fixed to `2026-05` and new advances default to `2026-05-21` (`Advances.tsx:110, 126`). Five summary cards are typed-in. Edit, skip, resume and view only alert. Delete collects a reason, says it moves to deleted records, then only alerts (`Advances.tsx:359-374`).

**F18 Expenses tab** and **F19 Payment History tab** are empty shells.

**F20 Create invoice.** Client, project, month, format, preview, generate. Screen states attendance is “locked” and “Approved” (`CreateInvoice.tsx:471-490`); no lock or approval exists. “Save as Draft” only changes the button label. Buttons on the success page (view, PDF, send) have no handlers.

**F21 Invoice list.** Month, search, filters, CSV. Outstanding = all invoiced; Paid = 0. Only status is `GENERATED`.

**F22 Invoice payments** show built-in sample records (`Payments.tsx:17-110`). **F23 Templates** is a title only.

**F24 Account menu.** Profile, organization settings, password, notifications, appearance, language link to pages that do not exist (`DashboardShell.tsx:396-410`; three returned 404 in the run).

### Status transitions found

| Field | Transition | Trigger |
| --- | --- | --- |
| `Attendance.paymentStatus` | null → `PAID` | Mark payment |
| `Attendance.status` | any of 6 → any of 6, even after `PAID` (RUN) | Attendance edit |
| `User.employmentStatus` | `ACTIVE` → `INACTIVE` | Exit (edit and import can set either) |
| `User.status` | → `AVAILABLE`, `ASSIGNED`, `INACTIVE` | Create, assign, exit |
| `Invoice.status` | created `GENERATED` | Generate |
| Payroll row (computed) | `Pending`/`Paid` | All present days paid |
| Advance (computed) | `Not Deducted`/`Partial`/`Repaid` | Nothing writes `autoDeducted`, so always Not Deducted |

## Calculations

The same attendance produces different money on different screens. Currency is rupees, formatted `en-IN`; `Client.country` defaults to India (`prisma/schema.prisma:85-112`). No rounding rule is stored: amounts are floating point, rounded only for display.

**Test data for the examples:** one employee, November 2026: 10 present, 2 half days, 1 work-from-home, 1 absent. Job role: cost 800, bill 1,200, night allowance 100, other 50, recoverable expense 20 per day.

### C1 Payroll gross (`app/api/payroll/route.ts:66-105`)

- Formula: present × rate + half × rate ÷ 2. Rate = the day’s `costRate`, else role cost rate. Allowances, work-from-home, advances and expenses are ignored. Net = gross.
- Example (RUN): 10 × 800 + 2 × 400 = **₹8,800**.
- Rounding: `Math.round`, no decimals. Dates: UTC month, start inclusive, end exclusive.
- An employee on two projects gets two rows of ₹8,800 each (RUN), so any sum doubles.

### C2 Payment marking (`app/api/payroll/payments/route.ts:29-101`)

- Period: 1st of month to today (UTC) or month end. Only `PRESENT` rows.
- Example (RUN): 10 rows marked; 2 half days and the work-from-home day stay unpaid; row shows **Paid**.
- INFERRED: in India time, “today” lags until 05:30.

### C3 Full and final (`components/payroll/FullAndFinal.tsx:95-141`)

- Wages: unpaid present, work-from-home, half (0.5). Allowances: added in full, **including for half days**. Rate: day’s `costRate`, else `dailyWage`, else `labourRate`.
- Less: outstanding advances; recoverable expenses from **every** attendance day, paid and absent included.
- Example after C2 (RUN, component rendered): wages 400 + 400 + 800 = 1,600; allowances 3 × 150 = 450; salary 2,050. Advances 3 × 5,000 = 15,000 (three test entries). Expenses 14 × 20 = 280. Net = **−₹13,230.00, receivable from employee**.
- Rounding: 2 decimals. Dates: shown in UTC. Service period steps whole months, clamped to month end, then days.

### C4 Invoice

- Screen: sum of bill rates on `PRESENT` days, GST 18% on top (`components/invoices/CreateInvoice.tsx:214-219`). Half days and allowances are dropped.
- Example (traced, not clicked): 10 × 1,200 = 12,000; GST 2,160; total **₹14,160**.
- Server summary (RUN) returns `totalInvoice` **14,850** = 10 × 1,350 + 2 × 0.5 × 1,350. The screen ignores it, yet shows 11 billable days.
- Number: `INV-<year>-<count+1>`, padded to 5 (`app/api/invoices/route.ts:4-6, 55`). INFERRED race across multiple servers; 8 parallel calls here did not collide.

### C5 Smaller calculations

| Calculation | Rule | Worked example |
| --- | --- | --- |
| Advance outstanding | max(0, amount − autoDeducted), `Advances.tsx:181` | 5,000 − 0 = 5,000 |
| Profile payroll tab | rate = active role cost, else dailyWage, else labourRate; day’s costRate wins (`PayrollTab.tsx`) | 8,800 on the test data (traced) |
| Project duration | ceil(end − start in days), `features/projects/service.ts:11-15` | 1 Nov to 30 Nov = 29 (traced) |
| Dashboard attendance rate | (present + half + WFH) ÷ (those + leave + absent); half counts 1 | 13 ÷ 14 = 92.9% (traced) |
| Client outstanding | sum of all invoice amounts; no payments subtracted | 14,160 + 14,160 = 28,320 |
| Employee code | `AUTO-<year>-<last+1>`, `features/employees/service.ts:15-41` | after `AUTO-2026-007` → `AUTO-2026-008` |
| Attendance report | count per status per employee, **server-local** month (`features/attendance/service.ts:439-477`) | 10 present, 2 half, 1 WFH, 1 absent = 14 |

### Rate snapshots are not stable

Editing a day re-reads the current job role. After a rate change, a note-only edit of a **paid** day moved cost from 800 to 999 (RUN). Editing an exited employee’s day blanked both rates to null (RUN). `features/attendance/service.ts:413-428`.

### States by feature

Loading, empty and failure handling is uneven, and no feature offers a retry control on failure. These come from a text search of each screen (paths under `components/` unless noted), not from clicking through. “Not found” means the search showed none.

Permission-denied is the same everywhere: a redirect to login or own dashboard, or an error message from a protected action.

| ID | Loading | Empty | Failure |
| --- | --- | --- | --- |
| F01 | Button disabled | n/a | Inline message (`LoginForm.tsx`) |
| F02 | “Loading...” | n/a, fixed numbers | Not found |
| F03 | Server-rendered | Messages per card (`dashboard/SuperAdminDashboardReports.tsx:325-471`) | Not found |
| F04 | Fetch-more and pending flags | Table-level | Toasts, filter error (`users/UserManagementPanel.tsx:240-410`) |
| F05 | Saving flag | n/a | Field errors, toasts (`employees/AddEmployeeScreen.tsx`) |
| F06 | Pending flag | Missing-worksheet error | Per-row errors |
| F07 | Server-rendered | Per-tab message (`EmptyProfileState`) | Not-found page |
| F08, F09 | “Recording…” | “Last Working Date Not Recorded”; no advances / expenses | Toast (`employees/profile/FnfTab.tsx:60-66`) |
| F10 | Page spinner, “Saving...” | Per profile tab | Page fetch errors logged; list stats show a dash |
| F11 | Page spinner, “Saving...” | Not found | Form error; list errors logged only |
| F12 | Page spinner | Not found | **Silent** |
| F13 | Page spinner | “No employees available” | **Console only** |
| F14 | “Saving...” | “No employees found” | Inline banner and toast |
| F15 | “Loading employee payroll data...” | Table-level | Only on thrown network error |
| F16 | “Marking Payment…” | n/a | Toast with server message |
| F17 | Loading flag | Table-level; “Loading employees...” also shows if there are none | Inline message |
| F18, F19, F23 | None | Placeholder | None |
| F20 | “...” in cards | Zeros | **Summary errors show as zeros**; generate error has no visible handler |
| F21 | “Loading...” | Table-level | Shows an empty list |
| F22 | None (sample data) | Table-level | None |
| F24 | None | n/a | 404 page |

## Coverage check

Counts from the file tree and schema reconcile with the catalog.

| Item | Count | Reconciliation |
| --- | --- | --- |
| Page routes | 29 | Listed below |
| API route files / handlers | 16 / 23 | 22 table rows, row 1 = two handlers |
| Server actions | 19, plus logout | 7 + 6 + 4 + 2 |
| Database tables (models) | 11 | All named under Stack |
| Enums / values | 9 / 30 | Role 4, Attendance 6, Employment 2, LabourRateType 2, Audit 5, Project 5, Assignment 3, InvoiceFormat 2, InvoiceStatus 1 |
| Free-text status fields | 3 | `paymentStatus`, `User.status`, `JobRole.status` |
| On-screen `<table>` elements | 23 in 19 files | Includes 2 in an unused component |
| Capabilities | 24 | F01-F24 |

| Page routes (prefix `/dashboard` unless shown) | Count | Catalog |
| --- | --- | --- |
| `/`, `/login`, `/dashboard` | 3 | F01 |
| `/admin`, `/employee`, `/view-only` | 3 | F02 |
| `/super-admin` | 1 | F03 |
| `/super-admin/employees`, `/add`, `/[id]` | 3 | F04-F09 |
| `/clients`, `/clients/add`, `/clients/[clientId]` | 3 | F10 |
| `/clients/[clientId]/projects`, `/add`; `/projects`, `/projects/add` | 4 | F11 |
| Top-level `/projects`, `/projects/add` (outside the login gate) | 2 | F11, duplicate |
| `/roles`, `/add`, `/[id]/edit` | 3 | F12 |
| `/assignments`, `/add`, `/projects/[id]/assignments`, `/add` | 4 | F13 |
| `/attendance` | 1 | F14 |
| `/payroll` | 1 | F15-F19 |
| `/invoices` | 1 | F20-F23 |
| **Total** | **29** |  |

Unused components: `EmployeeManagementPanel.tsx`, `AdvanceActionsMenu.tsx`, `ui/DatePicker.tsx`. The employee create/update/delete **actions** are still reachable through F05.

## Risks, conflicts and blocking questions

### Fix before any mobile client (PROPOSED)

1. Require login, role and organization checks on every route and action.
2. Lock down or remove `/api/google-sheet`; stop sending bank and ID numbers in lists.
3. Stop hard deletes from removing attendance and audit history. Deleting an ADMIN erased attendance that ADMIN had marked (RUN; `features/users/service.ts:608-625`). `deleteEmployee` also deletes the audit row it just wrote (`features/employees/service.ts:419-438`). Deleting an employee with advances fails on a foreign key (RUN).
4. Freeze rate snapshots and block edits to paid days.
5. Agree one pay formula, computed on the server.

### Code versus README and screen text

| Claim | Runtime |
| --- | --- |
| README: app for Super Admin and Admin users | Four roles exist |
| README: copy `.env.example` | File NOT IN REPO (checked tracked files) |
| README: middleware protects dashboards by role | Only four prefixes are role-checked |
| Invoice screen: attendance locked and approved | No lock or approval exists |
| Advance delete: moved to deleted records | Nothing happens |
| Advance form: project auto-assigned | User must pick it |
| Exit dialog: status becomes “Exited” | Stored as `INACTIVE` |

### Blocking questions before Phase 2

1. **Is this deployed anywhere with real data?** If yes, restrict access now; that should not wait for the redesign.
2. **Backend scope.** Your default is “small”. Securing the API plus submit, approve, payslip and reversal flows is at least “open” (INFERRED). May I assume open, or should Phase 2 design only what exists?
3. **Which journeys?** Approvals, payslips, disputes, reimbursements, timesheets and off-cycle runs are NOT IN REPO. Include them as PROPOSED?
4. **Users.** How many employees, approvers and admins? Do site workers have their own smartphones and email addresses? Is a supervisor the approver?
5. **Pay rules.** Which of C1, C3 and the profile tab is right? Are half days, work-from-home, leave and holidays paid? Are allowances halved? Is overtime due (`overtimeRate` is stored, never used in pay)?
6. **Billing.** Is invoicing in the mobile scope, or web only?
7. **Platform.** Unless you say otherwise: both platforms, and I will recommend the build approach in Phase 3.
