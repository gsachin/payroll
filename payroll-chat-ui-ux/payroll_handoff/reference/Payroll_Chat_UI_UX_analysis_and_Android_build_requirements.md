# Payroll Chat UI/UX analysis: fit with the tested data model and the Android extension

Dec 26, 2026 · Updated Dec 27, 2026 · @Sachin

## Result: the chat design is clear, but its screens use four different pay and billing rules

The UI/UX package covers the mobile product well: four roles, chat-first task entry, review before every write, amounts hidden by default, a server-confirmed write state, and employee self-service. It also exposes the same gaps the earlier code and data studies found, and adds a large set of records the current app does not have.

- **The same attendance month has three different money answers** inside the prototypes: the payslip and payroll summary pay Asha Demo **₹8,800** for November (10 present + 2 half days); "Mark salary as paid" totals the same month at **₹8,000** and explicitly excludes the 2 half days and 1 work-from-home day; the invoice preview bills **₹14,160** while the server's summary for the same attendance gives **₹17,523** including GST. The design shows the current bug as a note instead of choosing one rule.
- **Exit and delete keep the tested data losses.** Exit says “Project links will be removed” and “takes effect at once”; delete says “Attendance they marked will be erased”. Both match today's destructive code and contradict the proposed placement and history rules.
- **A supervisor has no role or scope.** Every screen shows Sam as “Admin”, yet denies pay, advance, exit and delete, which the server still allows an `ADMIN` to do. No add-person option can create a supervisor either.
- **Most new promises have no records behind them:** payslip, leave, expense claim, timesheet, pay question, profile-change request, approvals, client payment, activity comments, settings, notifications and the 4-digit PIN. Only the flow text exists.
- **Several approved forms would fail on today's server:** future joining date, spaced Aadhaar/`+91` mobile, creating “View only” or an Admin without a password through the employee form, adding a role without a code, adding a client without city/state/pin, giving an advance without client/project, and client payments that have no table.
- **The current developer baseline does not compile.** A clean `npm ci` and Prisma schema validation succeed, but `tsc --noEmit` and `next build` fail on four existing files, and `npm audit --omit=dev` reports 13 advisories including a critical `next` one. Dependencies, feasibility and the migration conditions are checked in section 11.

**Decisions update (Dec 27, 2026).** The product and delivery questions in section 9 have been answered, and the `R-01..R-10` configuration/rollout defaults were finalized on Dec 27, 2026. The confirmed pay, billing, supervisor, correction/lock, step-up, offline, leave/expense/advance and deployment rules are recorded in section 9 and in [HLD — Payroll Android Extension](HLD%20-%20Payroll%20Android%20Extension.md) section 2.4; no product or configuration decision remains open. Q1 confirmed there is no old/production data, so legacy migration and opening-balance work are out of scope. The [LLD — Payroll Android Extension](LLD%20-%20Payroll%20Android%20Extension.md) (draft) translates the HLD and all line items into DB / Backend / WebApp / Mobile App detail.

**What to do next.** Treat this package as the interaction design, with the business rules now fixed in section 9. Extend the data design with the request, payment, ledger and auth records below; make the server compute every amount and every status rule from that policy; fix the role and validation mismatches before designing the API; then build Android against a versioned JSON API with idempotency, not against server actions. The order is in section 8; finalized decisions and dependency/deployment gates are in sections 9 and 11.

**How this was reviewed.** Read all four playable prototypes (flow data and rendering logic), all four workflow maps, all 56 use-case storyboards, `index.html` and the README; parsed the flow JSON and recomputed the sample arithmetic with a script. Compared every flow against the current schema and routes (read-only), building on the earlier [as-is inventory](../Payroll%20mobile%20redesign%20Phase%201%20as-is%20inventory.md) and [tested findings and data design](Payroll%20deep%20analysis%20tested%20findings%20and%20data%20design.md). Dependency checks (`npm ci`, `prisma validate`, `tsc --noEmit`, `next build`, `npm audit`) were run for section 11. No browser was clicked, no request was sent to a running app, no Android build was run and no database migration was applied this pass; “RUN” and “tested” facts below come from the earlier study or the explicit “RUN” notes in section 11.

**Labels.** **UI** = read in this package. **CODE** = read in the current repository. **RECALC** = recomputed from the numbers shown in the prototypes. **INFERRED** = reasoned, not run. **NOT IN APP** = searched the current schema/API and absent. **RUN** = command executed in this pass; **LOCK** = resolved from `package-lock.json`; **NOT IN REPO** = no project or file exists in this repository.

## 1. What the package contains

| Item | Count | Notes |
| --- | --- | --- |
| Playable prototypes | 4 | Payroll admin, supervisor, employee, viewer |
| Workflow maps | 4 | One per role; “dark steps change records” |
| Use-case storyboards | 56 | Admin 24, supervisor 11, employee 12, viewer 9 |
| Role-specific flows in the playables | 46 | Admin 21, supervisor 9, employee 9, viewer 7 |
| Unique task names | 32 | One task can exist for more than one role |
| Flows marked **New** | 13 role-flows, 12 unique tasks | Employee 8, admin 3, supervisor 2 (one shared) |
| Review/confirm gates | 23 role-flows | Admin 15, employee 5, supervisor 3 |
| Flows requiring a PIN | 5 role-flows | Exit, delete, mark paid, give advance, employee change request |
| Flows that produce a file | 9 role-flows | PDF payslip, invoice, settlement; CSV attendance, payroll |
| Existing features referenced | 21 of 24 | F18 Expenses, F19 Payment History, F23 Templates are dropped, not replaced 1:1 |

**Navigation and shell (UI).** Bottom tabs: Chats, Activity, Tools, Me. A thread list, a chat with suggestion chips, `+` tool sheet, `Ask` answer chips, a form bottom sheet, a review card, a PIN step-up sheet, activity filters (All/Waiting/Done) with comments, account and sign out. Session role labels shown: Super admin, Admin, Employee, View only. Default hides money behind **Show amounts**; bank account and ID are masked in chat; mobile is not.

**Role flows (UI).**

| Role | Flows | New in this design |
| --- | --- | --- |
| Payroll admin (Super admin) | 21: business overview; add/import/find/exit/delete person; add client/project/role; assign; mark attendance; correct day; attendance report; payroll summary; mark salary paid; give advance; create/list invoices; record client payment; approve requests; account & settings | Record client payment; approve requests; account & settings |
| Supervisor (shown as Admin) | 9: mark attendance; correct day; attendance report; approve requests; ask payroll admin; find person; payroll summary; invoices; sign out | Approve requests; ask payroll admin |
| Employee | 9: my attendance; my payslip; question about my pay; apply for leave; claim expense; send timesheet; my advances; my details; sign out | Everything except sign out |
| Viewer (View only) | 7: business overview; find person; attendance report; payroll summary; invoices; clients and projects; sign out | None marked New, but masking, files and scoped reads are new behaviour |

The 32-task inventory and which are marked New is in Appendix A.

## 2. The central finding: four screens, four sets of status rules

The sample numbers below describe the prototypes as reviewed. The pay and billing rules were confirmed on Dec 27, 2026 (section 9); the screens must be updated to that one policy.

The prototypes reuse one made-up month (Asha Demo, November 2026: 10 present, 2 half, 1 work-from-home; daily cost ₹800, bill ₹1,200, night allowance ₹100, other allowance ₹50, recoverable expense ₹20 per day). The exit card names Ravi Sample but uses the same quantities. Applying what each screen shows:

| Status / item | Payslip & payroll summary | Mark salary as paid | Invoice preview | Full & final (exit) |
| --- | --- | --- | --- | --- |
| Present | 10 × ₹800 = ₹8,000 | 10 × ₹800 = ₹8,000 | 10 × ₹1,200 = ₹12,000 | counts unpaid only |
| Half day | 2 × ₹400 = ₹800 | **Excluded** (“2 half · not included”) | **Excluded** (“Half days are not on this preview”) | 0.5 wage (₹400 each) plus **full** allowance |
| Work from home | Not listed; still in net? | **Excluded** (“1 WFH”) | Not mentioned; server excludes | Paid as 1 day (₹800) plus allowance |
| Leave / absent | Not listed | Excluded | Not billed | Not paid |
| Holiday | Not listed | Not listed | Not stated | Not paid |
| Allowances | Not shown | Not shown | **Not included** in preview | Full per unpaid day (3 × ₹150 = ₹450) |
| Advances | Not shown (“Net” = wages) | Not shown | n/a | Deducted (₹5,000) |
| Recoverable expense | Not shown | Not shown | n/a | ₹20 × all 14 attendance days = ₹280 |
| GST | n/a | n/a | 18% on the labour subtotal | n/a |
| Total | **₹8,800**, “Paid on record” | **₹8,000**, confirmed 10 days | **₹14,160** | **₹3,230 to recover**, pending |

Sources: `1-playable/employee.html` flow `slip`; `1-playable/payroll-admin.html` flows `payv`, `pay`, `inv`, `exit`; storyboards `employee/03`, `payroll-admin/15,16,18,06`. The arithmetic was recomputed: 10×800 + 2×400 = **₹8,800**; the mark-paid total is 10×800 = **₹8,000** (₹800 short); invoice preview is 12,000 + 2,160 = **₹14,160**; FnF is 1,600 + 450 − 5,000 − 280 = **−₹3,230**.

**What the server's own summary gives for the same month (RECALC from `src/app/api/invoices/summary/route.ts`).** It counts present and half days and includes both allowances: 10 × (1,200 + 150) + 2 × 0.5 × (1,200 + 150) = **₹14,850** before GST; at 18% that is **₹17,523**. The prototype's ₹14,160 is ₹3,363 lower including GST.

This is not a presentation detail. The earlier study had left “which statuses are paid and billed, and whether allowances are billed” as an open decision; OD-02 and OD-03 now confirm one rule. The prototype screens had answered it differently on four screens and put the contradictions into the review cards users will trust; they must be rebuilt to the confirmed policy.

**Other sample contradictions (RECALC).**

| Shown | Where | Issue |
| --- | --- | --- |
| Asha November payslip: “Paid on record” vs payroll summary row: “Pending” | employee `slip`; admin `payv` | Same person, same month; one says paid, the other pending |
| Find person: December “Days marked 18 · Pay so far ₹14,400” while My attendance says 18 present and 1 half day | `find`; employee `myatt` | 18 × 800 = 14,400; the half day (₹400) is dropped here but included in payslip |
| New advance to Asha: Given ₹5,000, Repaid ₹0, Outstanding ₹5,000 | admin `adv`; employee `myadv` | Asha already has ₹5,000 outstanding in My advances; the balance card shows the new amount instead of adding it |
| Client outstanding ₹28,320 for Acme | viewer `proj` | Shown as 2 × ₹14,160, but the invoice list's second invoice (INV-2026-00011, ₹22,420) belongs to Bluebird; and the figure ignores payments although “Record a client payment” is in the same design |
| Attendance report 92 + 6 + 4 + 5 + 3 = 110 | `rep` | Adds up, but there is no Holiday row; the daily list has no Holiday option |
| Change bank account / change Language sample “New value: +91 98765 00000” | use cases employee/09, admin/22 | Mobile-number placeholder left in unrelated forms |

There is also a status-count mismatch in the UI itself: **Mark attendance** offers Present, Half, WFH, Leave, Absent (5); **Correct a day** offers six including Holiday; **My attendance** shows only 4 (Present, Half, Leave, Absent); **Attendance report** shows 5 (omits Holiday). The enum in `prisma/schema.prisma` has 6 (`AttendanceStatus`).

## 3. Flow fit with today's schema and API

### 3.1 Flows with a current-feature reference

These are marked non-New, but most still need new server behaviour for Android. The reference only says a related screen exists.

| Flow (roles) | Ref | What the current app has (CODE / prior RUN) | What the UI asks that is still missing |
| --- | --- | --- | --- |
| Business overview (admin, viewer) | F02, F03 | Admin dashboard is fixed placeholder counts; super-admin reports exist server-rendered | Live counts: today's headcount/attendance, active projects, invoiced this month, “waiting for you” requests (no request table); IST “today” |
| Add a person (admin) | F05 | `createEmployeeAction`: SUPER_ADMIN only; schema accepts `EMPLOYEE`/`ADMIN` only, requires a password for ADMIN, mobile 10 digits, Aadhaar 12 digits, joining date on or before today | UI offers “View only”, gives no password, samples “4 Jan 2027” (future), `+91 90000 00000`, spaced Aadhaar — all rejected; no bank details captured, yet payslip needs “Paid to XXXXXX 0000” |
| Import a spreadsheet (admin) | F06 | XLSX import creates/updates row by row, per-row errors, no preview | UI adds a dry-run preview, “nothing changed yet”, skip count, review and server confirmation; needs staged/two-phase import and idempotency |
| Find a person (admin, supervisor, viewer) | F04, F07 | SUPER_ADMIN-only profile; anonymous `/api/users`/`/api/employees` return full bank and ID; Admin cannot open the Employees page | Masked bank/ID in server response; Admin/supervisor/viewer access with scoping; “Show pay / Show attendance” second card is the same pay card in every prototype and does not show attendance |
| Exit an employee (admin) | F08, F09 | Sets `INACTIVE` at once, deletes all assignment links; FnF always pending, PDF is browser print; exit reasons are `RESIGNATION`, `TERMINATION`, `CONTRACT_END`, `RETIREMENT`, `OTHER` | Review copy says links removed/takes effect at once (see C1); UI labels “Resignation/Contract end…” need mapping; PIN; server-generated settlement PDF; settlement cannot be marked settled |
| Delete a user (admin) | F04 | Deletes attendance marked by the user (and user's own records) | UI makes erasure an explicit consequence (see C2); under the proposed design delete should be blocked/replaced |
| Add a client (admin) | F10 | `createClientSchema` requires city, state, pin code, country; server action has no auth check | Mobile form has only a single address line — fails validation; needs city/state/pin and auth |
| Add a project (admin) | F11 | `createProjectSchema` requires client, name, start/end, pin code, address; status five values; create action unauthenticated | UI status only Planning/Active/On hold; long date strings need ISO parsing on Android; no project edit/close flow |
| Add a job role and rates (admin) | F12 | `JobRole` requires unique `code`; create is a raw Prisma create; has bill, cost, night, other, expenses, expenses-recoverable, advances-outstanding; edit/delete API fail (params not awaited) | UI has no role code (create fails); no expense/recoverable fields even though FnF uses ₹20/day; no overtime; no edit/rate-change flow |
| Assign people (admin) | F13 | API supports end date, supervisor, job role, allocation, bill/cost overrides; no overlap check; UI web sends no job role, edit creates another | Mobile form asks project, person, job role, supervisor, from, allocation; **no end date or rates**, no overlap warning; exit is the only way to end a placement |
| Mark attendance (admin, supervisor) | F14 | Upsert per employee/date; no site/placement; bulk silently skips invalid rows; no future-date check; re-reads current role rates on every save | Site-first flow, default present, per-person exceptions, review, server-confirmed count; needs site on the day, per-row results, transactions, idempotency; Holiday missing from the daily list |
| Correct a day (admin, supervisor) | F14 | `editAttendance` overwrites status/notes and re-reads current job role rates; paid days can be edited | Change history (reason, actor, time), fixed rates, warning on paid day matches proposed rule, but no adjustment flow; “Was: Present” is hard-coded |
| Attendance report (admin, supervisor, viewer) | F14 | Login only; month uses server-local dates; CSV built in browser; employee report month server-local | IST month, role/site scoping, server-generated correctly quoted CSV; viewer/supervisor org-wide scope question |
| Payroll summary (admin, supervisor, viewer) | F15 | `/api/payroll` is anonymous, no org filter; one row per active assignment, so two placements duplicate full gross; gross includes half days only; advances/expenses hard-coded “₹0”; net = gross | One pay line per person/month, breakdown by placement, consistent status rules, filtered by project, role scoping, hidden amounts not just CSS, CSV server-side |
| Mark salary as paid (admin) | F16 | No confirmation; only PRESENT through today (UTC); requires auth role+org; repeat 409; no reversal | Review + PIN, half-day/WFH exclusions conflict with payslip (C4); needs pay-run/pay-line and reversal/adjustment; idempotent retry |
| Give an advance (admin) | F17 | List/add batch to employees needs clientId, projectId, date, amount; no repayment writer (`autoDeducted` always 0); fixed month `2026-05` | UI sends no client/project; balance cannot decrease; bulk “3 people” shows no total; needs advance ledger |
| Create an invoice (admin) | F20 | POST accepts browser-supplied amounts, no auth, duplicates allowed; screen uses present bill rates only; PDF/send buttons dead | Server-computed invoice lines, server totals, duplicate guard, PDF, GST rule; OD-03 resolves half-day/allowance/GST rules; placement periods must still be enforced |
| Invoices (admin, supervisor, viewer) | F21 | List unauthenticated; status only GENERATED; Paid=0; outstanding=all invoiced | Role scoping; status lifecycle needed once payments/void exist |
| Approve requests / record client payment / account settings | F22, F24, New | Payments tab is sample data; account links 404 | All new records — see 3.2 |

### 3.2 New flows and the records they need

| UI flow | What it promises | What the current app has | Minimum new records/API |
| --- | --- | --- | --- |
| Employee: My attendance | Month summary; flag a wrong day | Employee attendance read exists in service, no self-service API; actor-scoped | Employee-scoped read API; status rules; tap wrong day routes to pay question |
| Employee: My payslip | Month card with gross lines, net, paid status, masked bank, PDF | No payslip or pay run | Pay run/line, payslip PDF, status from pay line not day flag |
| Employee: Question about my pay | Categorised query, day/message, review, Open status, reply in thread | Nothing | Request/ticket + reply thread, payroll-admin inbox/reply flow |
| Employee: Apply for leave | Type/date/reason, review, waiting for supervisor; balance shown to approver | Nothing; leave is only an attendance status | Leave request, leave balance/ledger, approver routing, effect on attendance/pay |
| Employee: Claim an expense | Receipt photo/file, amount, date, for, review, waiting for approval | Nothing; Expenses tab empty; FnF uses per-day recoverable expense | Expense claim + attachment, approver, pay-run reimbursement or recovery, FnF link |
| Employee: Send my timesheet | Week card, confirm/correct, review, waiting for Sam | Nothing | Timesheet week/lines, approval, link to attendance/corrections |
| Employee: My advances | Given/repaid/outstanding | Advance table, but `autoDeducted` never written | Self read API; repayment/deduction ledger |
| Employee: My details | Masked profile; request change to bank/mobile/address; PIN; nothing changes until approved | Profile fields exist; no request, no PIN | Profile change request + field approval + step-up verification, audit |
| Admin: Record a client payment | Pick invoice, amount, date, bank reference, review, record | Sample-only Payments tab; no payment table | Invoice payment/receipt with allocation, reversal, outstanding calculation |
| Admin: Approve requests | Card (sample is leave), approve/return/reject, comment, send | Nothing | Generic request engine, decision history, comment, routing, visibility for all types |
| Supervisor: Ask payroll admin | Category + message, reply in chat | Nothing | Query/thread routed to payroll admin |
| Admin: Account and settings | Language, notifications, password, organisation | Dead links; no preference store | Preferences, notification channels, password change, locale; org edit permission |
| All: Activity + comments | Filter All/Waiting/Done; comment on any event | Only EmployeeAuditLog for employee CRUD; often deleted with the user | Append-only activity/event feed and comments, visibility, scoping |
| All: Chat shell, Show amounts, PIN, files in chat | Deterministic task entry, client masking, step-up, generated files | None in current app | Capability manifest per role; server-side masking; step-up token; scoped file endpoints |

The two existing stages that are not in the new tools — F18 Expenses, F19 Payment History, F23 Templates — are empty or sample screens today. They are replaced by Claim an expense, Record a client payment and the generated invoice PDF, so nothing of value is dropped. Users, roles and assignments are still not editable in the mobile design (section 3.3).

### 3.3 Lifecycle gaps in the design

Not present in any prototype flow (searched the 46 role-flows): edit or deactivate a client/project; edit or delete a job role/change a rate; transfer/end a placement without exiting the worker; edit a person's job/address/wage; upload ID or bank documents at hire; capture bank details at hire; change repayment/deduction of an advance; reverse a salary payment; void or credit an invoice; answer an employee pay question as admin; approve a timesheet or profile change on the admin side; mark a settlement settled; filter attendance by site; notification inbox/read state; offline drafts; retry on any form other than the salary-payment edge case; password reset or forgotten PIN. The admin and supervisor approval flows show only one sample card each (leave for admin, expense for supervisor), so every other request type has no decision screen.

## 4. What the design gets right against the tested findings

Credit where due: several prototype behaviours directly answer earlier failures *if the server supports them*.

| Tested gap (earlier study) | UI response | What the server still must do |
| --- | --- | --- |
| Finding 1: no site on attendance → wrong client billed | Mark attendance starts with site `Acme · Tower A` | Record placement/site on each attendance day; billing derives from the day, not current assignment |
| Finding 5: bulk marking silently skips rows | Review lists people and exceptions; done says “server confirmed 5 records” | Transactional batch write returning per-row result; reject/ report every refused row; idempotency key |
| F16: mark payment had no confirmation | Review card, PIN, “Waiting for the server”, Retry, “Not saved. Nothing changed” | True idempotent write; only show unchanged on server-confirmed failure; add reversal/adjustment |
| F12/F13/F15 failure states swallowed | Global dark-step rule: nothing shows saved until server confirms; failed state offers Retry | JSON error contract with field errors; retry-safe actions |
| Bank and ID exposed in lists | Chat cards mask bank `XXXXXX 0000` and ID `XXXX XXXX 0000`; `Show amounts` toggle | Server-side field masking by role; send masked values, not CSS-hidden values; scope reads |
| No employee self-service | Employee role has attendance, payslip, query, leave, expense, timesheet, advances, details | New tables and self-scoped endpoints (section 6) |
| No approval workflow | Approve requests + comments; Waiting/Done states; permission-denied replies for each role | Request state machine, approver routing, role matrix enforced server-side |
| Invite/change data entry by chat error | Answer chips for enumerated choices; forms for values; review before confirm; missing field named before send | Server-side validation from the same schema; never trust client-rendered options |
| No HTML portal for field staff? | Mobile-sized 390×844, 44px controls, bottom sheets, no tables | Android accessibility and offline design (section 7) |

The denied-action messages are good UX (`That isn't available to you…`, `Only the payroll admin can do that…`, `You have view-only access…`). They require a server that returns 403 consistently; today most read routes are anonymous and `ADMIN` still has pay/advance/exit powers the supervisor flow denies.

## 5. Where the design conflicts with the tested findings and proposed data design

These are review findings against the package and the code at review time. Where a finding was resolved by the Dec 27, 2026 decisions, section 9 and the HLD are authoritative.

**C1 — Exit still removes project links and takes effect immediately. CONFIRMED (UI + CODE). Resolved by OD-05.**
The review card shows `Project links: Will be removed` and warns “This takes effect at once and cannot be undone here”; the done line says “is now inactive”. `app/api/employees/[id]/exit/route.ts` marks `INACTIVE` immediately regardless of the chosen last working date and runs `projectAssignmentEmployee.deleteMany` (line 81). That is finding 3 and the proposed rule “Placement ended, never deleted”. OD-05 confirms exit defaults to the last working date, ends placements on that date and blocks access afterwards, with final documents available securely and FnF separate. The UI should say the placement ends on the last working date, history stays, and access stops then (not now). There is no placement-end/transfer flow other than exit.

**C2 — Delete makes the attendance-erasure bug a feature. CONFIRMED (UI + CODE). Resolved by OD-05.**
The delete card warns `Attendance they marked: Will be erased` and offers `Delete a test user`; `deleteEmployee` and `deleteUser` both call `attendance.deleteMany` on `markedById`/`employeeId`. The earlier run showed deleting an admin erased two workers' day. Under the proposed design records with history cannot be deleted and people are deactivated. OD-05 confirms users with history are archived/deactivated and only zero-history test accounts may be hard-deleted. Remove hard delete for anyone with history; never let deleting a marker change other people's days.

**C3 — Paid-day corrections have the right warning but no mechanism. CONFIRMED (UI) / INFERRED. Resolved by OD-04.**
`Correct a day` warns “This day is already paid. Saving records a correction; it does not move money.” That matches the proposed Attendance change + next-run adjustment, but:
- `editAttendance` overwrites the row and re-reads current role rates (earlier runs: a note-only edit moved a paid day's cost 800 → 999; an exited employee's rates went null). There is no change-history table.
- No adjustment flow exists anywhere: the UI says money does not move, but nothing later moves it. Add “adjust on next pay run” as a visible result of a paid-day correction.
- “Was: Present” is hard-coded; the real screen must show the server's current status.
- OD-04 confirms the cutoff: pre-lock Supervisor/Admin correction with append-only history; post-lock Admin-only adjustment with step-up, with unpaid differences on the next pay run and billed differences by credit note/next invoice adjustment.

**C4 — Mark salary as paid contradicts the payslip and payroll summary. CONFIRMED (UI); one rule missing. Resolved by OD-02/OD-04.**
Same month/person: net **₹8,800** in payslip and payroll summary, but the payment review says **₹8,000**, excludes 2 half days and 1 WFH, and says server confirmed 10 days. The payslip says **Paid on record** while the summary says **Pending**. The original payment route only marks `PRESENT` rows (`app/api/payroll/payments/route.ts`), so the UI's exclusion matches today's code, but the payslip and summary include half days. Also “Net” is really gross: allowances, advances, recoverable expenses and reimbursements are absent from payslip and payroll rows, while the exit FnF deducts an advance. OD-02 confirms one server-owned pay rule across payslip, summary, mark-paid, FnF and adjustments (Present/WFH = 1, Half-day = 0.5, Absent/unpaid = 0, allowances prorated, overtime off), and OD-04 confirms lock/adjustment rules. The UI needs a server-declared rule per screen (“paid statuses”, “paid amount”) and a pay-run line with a breakdown (gross, allowances, advance deduction, expense recovery/reimbursement, paid amount, paid date, paid to bank last 4). “Cannot be reversed here” stays true only until the reversal/adjustment flow is added.

**C5 — Invoice preview preserves the underbilling bug and adds no duplicate guard. CONFIRMED (UI + CODE).**
The preview mirrors today's screen bug: 10 × ₹1,200 = ₹12,000, GST ₹2,160, total ₹14,160, note “Half days are not on this preview.” The server summary for the same attendance is ₹14,850 before GST (₹17,523 with 18%) because it counts half days and allowances. Deciding not to bill half days/allowances is a business choice, not a preview note; OD-03 now confirms half-days at 0.5, contracted allowances prorated, and GST 18%, so the screens must show the server breakdown. Still absent from the design:
- The invoice record is created from client-supplied totals (`/api/invoices`); the UI must send only client/project/month and let the server freeze lines from attendance days (placement, day, rate, allowances, tax).
- Duplicate live invoices for the same client/project/month are accepted today; the unique index in the proposed design needs a UI message (“An invoice already exists; open it or void it”), and the design has no void/credit flow (OD-10 adds credit-note/compensating-payment reversal and the invoice status lifecycle).
- Assignment start/end dates are ignored today; the invoice preview should show the placement period and refuse days outside it.
- The invoice list has one status (`Generated`) and no paid/partial/overdue/void state, though “Record a client payment” is new and OD-10 defines the lifecycle.

**C6 — Advances cannot be repaid and lose their context. CONFIRMED (UI + CODE). Resolved by OD-09 and finalized R-06.**
`My advances` shows Given/Repaid/Outstanding, but nothing in the current code writes `autoDeducted`; Repaid is always ₹0. The give-advance flow has only person, amount, date, note while `POST /api/advances` requires clientId, projectId, date and employeeIds; it will fail from a mobile form. The post-add balance ignores the existing ₹5,000 shown for the same person elsewhere. “3 people” × ₹5,000 shows no batch total. Deductions never appear in payslip or mark-paid totals, only in FnF via `Math.max(0, amount - autoDeducted)`. OD-09 resolves the design: advance client/project allocation optional, single ledger, automatic recovery with cap, FnF settles remainder, zero interest.

**C7 — Expense claims and the FnF “recoverable expense” are opposite directions. CONFIRMED (UI + CODE). Resolved by OD-08 and finalized R-05.**
Employee `Claim an expense` is “bus travel to site” ₹640: money owed **to** the employee. The exit FnF card shows `Expenses −₹280`, from `expensesRecoverable` × 14 attendance days (including paid and absent days), deducted **from** the employee; the `Claim` does not appear in FnF. The current schema/job role has `expenses` / `expensesRecoverable` per-day fields, but the mobile Add role form cannot set them, and the claim table does not exist. The data design must separate an approved employee reimbursement from a cost recoverable from the employee, and FnF/pay runs must derive both from ledgers, not from every attendance row. OD-08 confirms this separation and that recovery comes from approved items, never from every attendance day; finalized R-05 requires a receipt, leaves categories/limits Admin-configured and pays reimbursements through the next payroll run by default (or enabled direct bank payout). The FnF sample also reproduces the old quirks: WFH paid, full allowance for half days, expense on paid days.

**C8 — Timesheet has no defined relationship with site attendance. CONFIRMED (UI) / INFERRED. Resolved by OD-06.**
`Send my timesheet` shows a week card and asks “Is this right?” with “Yes, submit” / “No, Thursday was half”. Choosing “No…” still goes straight to the same review and submits only the answer text; it does not create a correction or show Thursday changed. Then it waits for Sam. Meanwhile attendance is marked daily by supervisor/admin at site. Nothing in the prototype says whether timesheet overrides attendance, feeds it, triggers corrections, or is just evidence; OD-06 confirms attendance remains the source of truth, timesheet is evidence plus an attendance-change request requiring approval. Also no supervisor/admin screen exists for timesheet review (only leave and expense samples).

**C9 — Leave promises balances that do not exist. CONFIRMED (UI). Resolved by OD-07 and finalized R-04.**
Casual/Sick/Unpaid leave; approval card shows “Balance after: 6 days”; employee told “Waiting for Sam to approve”; admin can also approve leave. No leave balance, accrual, year, or ledger exists; current payroll treats leave as unpaid (earlier run). The design doesn't say whether approved leave writes `LEAVE` attendance days, whether any leave is paid, or whether leave can overlap existing attendance/holiday. OD-07 confirms configurable leave types/balances, Supervisor approval for own team with Admin override, approved leave writing attendance through a recorded change, only explicitly paid leave types affecting payroll, and unpaid leave not billed unless contracted. Finalized R-04 makes leave types Admin-configured with zero opening balance, `paid=false`, no accrual/carry-forward and no billing unless explicitly configured.

**C10 — Supervisor is an Admin without a role, scope, or matching permissions. CONFIRMED (UI + CODE). Resolved by OD-01 and finalized R-01.**
Sam's header and Me screen say `Sam Supervisor · Admin`. Supervisor flows allow mark attendance, correct day, attendance report, approve requests, ask payroll admin, find person (masked), payroll summary, invoices; they deny pay/mark paid/advance/disburse/delete/exit. Current server: `ADMIN` is allowed `POST /api/payroll/payments`, exit, advances, etc., and `POST /api/payroll`/attendance reads are org-wide or unscoped. `Add a person` app-role options are Employee, Admin, View only (no Supervisor). So there is no way to create the supervisor persona, and if Sam is created as Admin the server gives him powers the UI denies. OD-01 confirms `SUPERVISOR` as a first-class database role with full organisation-wide salary and invoice visibility, retaining the prototype supervisor flows plus audited client-payment recording and denying unlisted writes; finalized R-01 sets `Project` as the site boundary, scopes team approvals to placements assigned to that Supervisor, and keeps all other Supervisor writes denied. The server still needs a capability matrix and scoped queries. `VIEW_ONLY_ADMIN` exists as a role but the design calls it Viewer; add-person via the employee path rejects it.

**C11 — Approved forms fail today's validation and API contracts. CONFIRMED (UI + CODE).**

| Flow | Form shows | Server today | Effect |
| --- | --- | --- | --- |
| Add person | Role View only; no password; joining 4 Jan 2027; mobile `+91 90000 00000`; Aadhaar `0000 0000 0000` | `createEmployeeSchema`: roles EMPLOYEE/ADMIN only; ADMIN needs password + confirmation; joining date ≤ today; mobile 10 digits; Aadhaar 12 digits | Only an Employee with reformatted mobile/Aadhaar and past/today joining date can save; Admin, View only and future join fail; bank not captured; OD-01 additionally requires the Supervisor role option |
| Add client | Single address line, no city/state/pin | `createClientSchema` requires city, state, pinCode, country | Validation failure |
| Add role | No code; pay/bill/night/other | `JobRole.code` unique required; fields named billRate etc.; no mapping; raw create | Prisma failure unless API generates/maps; no recoverable-expense input |
| Assign people | Project, person, role, supervisor text, from, allocation | API supports end date, overrides; supervisor expects id; job role id | Text supervisor/role names need lookup; no end date/override means placement is open-ended |
| Give advance | Person(batch), amount, date, note | API requires clientId, projectId, employeeIds, ISO date | Fails without client/project; OD-09 makes client/project allocation optional |
| Add person bank | Later “change bank” request; no hire capture | User has bank fields but mobile hire form never collects them | Payslip “Paid to XXXXXX 0000” and pay transfer have no first bank record |
| Exit | Reason labels mixed case | API expects uppercase enum | Mapping needed (small) |

**C12 — Client payments and outstanding still use today's wrong formula. CONFIRMED (UI + CODE). Resolved by OD-10 and finalized R-02.**
Viewer client summary: `Outstanding ₹28,320` = 2 × the ₹14,160 invoice (and ignores the ₹22,420 invoice in the same sample list), matching `ClientOverviewTab` (“payments not tracked”). After recording ₹14,160 against INV-2026-00012, the design has no paid/partial state or recalculated outstanding. A client payment record needs amount, date, reference, method, allocation, reversal, duplicate-reference protection, and invoice status derived from it; `Payments.tsx` sample data must be removed. OD-10 confirms Supervisor payment recording with audit logging and records default mechanics: partial payments, overpayment rejected, unique reference per client, compensating-payment/credit-note reversal, and the `GENERATED → PARTIALLY_PAID → PAID` plus `VOID`/`OVERDUE` lifecycle. Finalized R-02 sets Net 30 default payment terms, rejects overpayment (including at final settlement), requires per-client unique references, and uses system-numbered immutable credit notes linked to the invoice.

**C13 — PIN/step-up is specified inconsistently and has no server model. CONFIRMED (UI) / NOT IN APP. Resolved by OD-11 and finalized R-03.**
PIN gates exit, delete, mark salary paid, give advance and employee profile change — but not create invoice, record client payment, correct a paid day, add/import employees, or settings. Why an advance needs a PIN while a client payment does not is not explained. The prototype accepts any 4 digits, has no enrolment, attempt limit, lockout, reset, expiry, or server verification; the schema has no PIN/step-up/device table. OD-11 confirms device biometric with server-verified hashed PIN fallback, attempt rate-limit/lockout, Admin or re-auth reset, and step-up gating money movement, payroll finalisation, destructive actions, post-lock corrections and bank/ID changes. On Android, pair server-verified step-up with device biometric/PIN; never store a clear PIN. Finalized R-03 sets a 4-digit numeric PIN (matching the prototype) with server-side hashing and lockout after 5 consecutive failed attempts for 15 minutes (or until Admin/re-auth reset), policy-configurable.

**C14 — “Not saved. Nothing changed.” is not guaranteed by today's APIs. CONFIRMED (UI + CODE). Resolved in design by AD-05/OD-13.**
The retry card tells the user nothing changed after a network drop. No route accepts an idempotency key; a payment that succeeded then lost its response returns 409 “already paid” on retry (earlier run); duplicate advances/invoices are accepted; bulk attendance is not transactional. Android will spend more time on flaky mobile networks than the desktop app, so the server needs an `Idempotency-Key` (or `clientActionId`) per confirmation tied to actor + action, returning the original result on replay; review cards must distinguish “not sent” from “sent, result unknown” until confirmed. AD-05/OD-13 require this for every confirming mutation; conflicts reject only changed rows and show current server values.

## 6. Required changes and additions to the proposed data design

The prior design's five records stay the base. Changes needed for this UI/Android:

| Record | Change / addition | Why the prototypes need it |
| --- | --- | --- |
| Placement | Person, project/client, job role, **supervisor**, allocation, start, **end date + end reason**, agreed bill/cost rates/overrides; ended never deleted; no overlaps | Assign flow, exit correctness, invoice validity, supervisor scope |
| Attendance day | Person, **placement/site**, work date (date only, IST), shift, status (all 6 incl. Holiday), hours if overtime, **rates fixed at first marking**, marked by, version | Site-based marking, correct-day, report, invoice/pay from the same day |
| Attendance change | Old status/rates, new, reason, actor, timestamp, link to pay adjustment | Correct a day; C3 |
| Pay run and pay line | Person + period; status rule used; days; gross; allowances; advance deduction; reimbursements; recoveries; net payable; paid date/reference/bank; **reversal/adjustment lines**; payslip snapshot | Payslip, mark paid, payroll summary, FnF; ends per-day `PAID` flag |
| Invoice and invoice line | One line per billable attendance day/placement with rate, units, allowances, tax; server totals; **multiple lines per day blocked while live**; status `draft/generated/partial/paid/void`; void reason | Invoice preview/total, half-day/allowance rule, duplicate prevention |
| **Request** (shared) + **RequestEvent/comment** | Type (`leave`, `expense`, `timesheet`, `pay_query`, `profile_change`), requester, subject/period, payload, status (`waiting`, `approved`, `returned`, `rejected`, `answered`), approver/route, decision, comment, immutable events | Approve requests, queries, change requests, activity Waiting/Done |
| **Expense claim** + attachment | Amount, date, category/for, receipt file, status; approved reimbursements; separate from per-day recoverable cost | Claim an expense, supervisor approval, FnF/pay |
| **Leave balance/ledger** + policy | Type, entitlement, opening, accrual, taken, adjustment; dates and days requested; approved leave writes attendance through a recorded change; only configured paid types affect payroll | Apply for leave, “Balance after 6 days” |
| **Timesheet week** + lines | Employee, week, per-day status, linked/corrected attendance, submit/approve, attendance-change request; attendance remains pay/bill source (OD-06) | Send my timesheet |
| **Pay question / conversation** | Category, attendance day (optional), message, thread messages, status, answered by | Question about my pay; supervisor Ask payroll admin; admin reply inbox |
| **Advance + repayment/deduction ledger** | Advance given (client/project allocation optional, OD-09), repayments/deductions per pay line, outstanding derived across all advances; batch id | Give an advance, My advances, FnF, payslip deduction |
| **Invoice payment** | Invoice, amount, date, reference/method, allocation, reversal, unique live reference per client; Supervisor recording allowed with audit; partial payments, credit-note reversal, status lifecycle per OD-10 | Record client payment; derived outstanding/paid status |
| **Activity event + comment** | Actor, verb, entity, summary, visibility/org, created at; append-only; comment author/time | Activity feed; replaces audit loss; notifications source |
| **File attachment** | Owner/entity, kind (receipt, payslip, invoice, settlement, report), storage key, checksum, size, access scope, expiry/retention | Receipt upload; files in chat; secure share |
| **User/step-up additions** | First-class role `SUPERVISOR` in DB with full (org-wide) salary/invoice visibility; resource scope per finalized R-01; bank/ID fields with masked read views; **credential/step-up table** (hashed PIN, attempts, lockout, reset) plus biometric grant; sessions/devices/push tokens; preferences (locale, notification channels) | Supervisor persona, PIN flows, login/sign-out, shared phone, settings, notifications |
| **Opening balance / migration** | No legacy migration (Q1: no old data); seed/canonical fixture only; if real data is later discovered, pause and plan review-list migration | Prevent accidental import of local `dev.db` |
| **Rates and allowances config** | Confirmed OD-02/03 policy: Present/WFH=1, half=0.5, absent/unpaid=0, paid leave/holiday only by explicit policy, allowances prorated, overtime off; contract bill overrides; GST 18%; policy version returned to clients; recoverable expense fields in role form kept separate from claims | One rule for payslip/summary/mark-paid/invoice/FnF; remove hard-coded notes |

**Server rules that the UI depends on (add to the earlier rules list).**

- The server returns the rule it applied (`paidStatuses`, `billedStatuses`, allowance treatment) with each summary/payslip/invoice/pay run; screens do not hard-code them.
- Masked fields and amount visibility are decided on the server by role and scope; `Show amounts` only reveals values already authorized for that user. Never ship full bank/ID to a chat client that shows masked values.
- Every confirming action takes an idempotency key and returns a per-item result; partial bulk saves return `accepted` and `rejected` arrays with reasons and never report blanket success.
- Every money-changing action is reversible by a new record (payment reversal, invoice void/credit, pay adjustment, advance adjustment), not by editing history.
- Dates: work date is a date in Asia/Kolkata; “today” and future checks use IST; pay/invoice month boundaries use IST. The prototype's “Today · 25 Dec” and month pickers must come from server time, not device time.
- Money in whole paise, rounded once on the server; display in `en-IN` format.

## 7. Android native requirements

The public web app and server actions exist, but Android should not reuse server actions or HTML screens. This section turns the UI contract into an Android/API contract.

### 7.1 API and auth

- Expose a JSON API for every flow, versioned (e.g. `/api/mobile/v1/...`), with a shared response envelope. Today routes mix raw Prisma returns, `{success,data}`, and unhandled 500s; omitted auth on most read/write routes must not be inherited by the app.
- Login: email or mobile number + password (Q2 baseline) returning a short-lived access token + refresh/revocation, or a session token stored in Android Keystore-backed storage. Re-read role, organization, employmentStatus and permission scopes from the database on every request; don't trust a token claim like the current JWT-cookie behaviour (earlier run: demoted Admin kept payment rights; exited employees could still log in).
- Server permission matrix per capability (view overview, mark attendance, correct paid day, mark paid, approve leave/expense/timesheet/query, record client payment, delete/exit, view payroll, download files). Return 403 with the same plain messages; do not rely on hiding tools. Provide a capability manifest endpoint (`GET /me/capabilities`) that drives the Tools sheet, chips and denied responses.
- Scope rules: organization always; `SUPERVISOR` has full, organisation-wide salary and invoice visibility (OD-01) plus prototype write capabilities and client-payment recording with audit (OD-10); finalized R-01 sets `Project` as the site boundary, scopes approvals to placements assigned to the Supervisor, and denies all other writes; employee is self only; Viewer is org read-only. No org-less list queries.
- Step-up (OD-11): gated actions request an action-specific step-up grant verified server-side; use Android BiometricPrompt with server-verified hashed PIN fallback (never stored on device). Rate-limit attempts and lock out; Admin/re-auth reset. Gate money movement, payroll finalisation, destructive actions, post-lock corrections and bank/ID changes.
- Rate limit login/PIN, audit all writes, sensitive reads and file downloads, and make login/logout clear local caches.

### 7.2 Offline attendance and retry

- Site supervisors often mark attendance at a gate with weak signal. Let them open today's site roster offline (cached placement list for today), set exceptions, and queue one idempotent batch with a client-generated action ID. Show `Draft` → `Sending` → `Saved`/`Some rows rejected`, never a false “saved”.
- Cache only the minimum roster (names/IDs/status options) encrypted or in app-private storage; clear on sign-out; no bank/ID/amount cache for roles that don't need it.
- Reconcile conflicts: if the server day changed since cached, reject that row with the current status and let the user review; never overwrite silently.
- Other writes can require online connectivity but must have the same idempotency key and retry state.
- WorkManager for sync/retries, network awareness, and pending count on the attendance card.

### 7.3 Chat-first interaction on Android

- Implement the assistant as a deterministic action router over the capability manifest, not free-form generative control of money actions (confirmed OD-13: no LLM in v1). Suggestion chips and tools come from the server; free text maps to known task keywords with the same deny rules; unrecognized text asks to use `+` (the prototype's answer).
- Persist task state across rotation/process death: current flow, step, form values, review card, pending idempotency key. Restore scroll and focus; back button cancels a step only with confirmation if data entered? At minimum match the prototype's “Cancel → nothing saved”.
- Bottom sheets for forms/PIN/tools/mark list must handle IME resizing, TalkBack labels, focus order, and 48dp touch targets. The prototype's 390×844 fixed frame is a baseline, not a constraint: support larger fonts, small phones and tablets; no horizontal tables.
- Keyboard types per field: numeric for amount/PIN/Aadhaar/pincode, email for email, phone for mobile; date picker with ISO server values, display `4 Jan 2027`; strip spaces/+91 before sending to existing validators or migrate validators.
- Persist chat/thread history only as needed; task cards can be reconstructed from local log or server results.

### 7.4 Masking, privacy and shared phones

- Server returns masked bank (`XXXXXX 0000`), masked ID (`XXXX XXXX 0000`) for every role that doesn't need full details, and mobile by policy (the prototype shows full mobile; decide). Do not ship unmasked values behind a client toggle.
- `Show amounts` hides money by default on cards and resets on sign-out (OD-11); implement as a local reveal of authorized values, not a reason to omit authorization.
- Notification text excludes amounts/PII (OD-12); mask task-switcher previews or offer a privacy setting; consider `FLAG_SECURE` for payroll/payslip screens if required by policy; no screenshots of bank details in logs/crash reports.
- Shared-phone flow (OD-12): sign-out wipes chat history, cached data, offline roster/drafts and tokens; session timeout/auto-lock; re-auth for PIN step-up.
- Receipts and files: scope download URLs to the requesting user/org and expiry; share via FileProvider; strip metadata (EXIF/GPS) from uploaded receipt photos only if policy allows (keep evidence original separately); validate size/type; PDFs generated server-side.

### 7.5 Files, camera and notifications

- Server-side generators for Payslip PDF, Settlement PDF, Invoice PDF, Attendance CSV, Payroll CSV. CSV must quote fields/commas and not prepend thousands separators (earlier inventory: unquoted CSV and `8,800` broke columns); employee exports must omit bank/ID unless authorized.
- File cards in chat: download with progress, open in PDF viewer, share intent; offline error with retry; file access checks role/scoping every time. Settlement/payslip PDFs should show the same pay-line data as the card, not a separate calculation.
- Receipt capture: CameraX/photo picker, multi-page? at minimum one file, retry upload, preview; the prototype shows “Take photo / Choose file” and review says “Receipt: Attached”.
- Notifications (OD-12): English + Hindi in v1; FCM push + in-app for request submitted/decided, payslip ready, query reply, invoice generated/paid, attendance reminder if wanted; email optional. Deep link to the relevant chat/thread; channels/toggles from settings; in-app badge on Chats/Activity. Activity feed and notifications need a server event source and read state; payloads omit amounts/PII.

### 7.6 Mobile testing that will be needed

- Contract tests per flow and per role against the permission matrix (allow and 403 cases).
- Idempotency/concurrency tests: double tap confirm, lost response then retry, two supervisors saving the same site, two invoices same month, duplicate client payment reference, two payments for same employee.
- Time/locale tests: IST midnight, month boundary at 00:00 IST, future date rejected, last working day on a holiday/month-end, leap year, en-IN formatting, paise rounding.
- Status-rule tests: one fixture month checked across payslip = mark paid = payroll summary = invoice = FnF = report, expecting one agreed amount per rule.
- Android: offline queue, process death, rotation, large text/TalkBack, notification deep links, file share, camera permission denied, revoked/expired token, demoted role mid-session, exited employee.

## 8. Order of work (continuing the earlier plan)

The earlier order stands; this package inserts four UI-specific gates before Android code.

1. **Apply the decisions in section 9** (payment/billing statuses, allowances, supervisor role, approvals routing, timesheet vs attendance, expenses, advances, exit/delete semantics, step-up, offline, no-old-data fresh start) and the finalized `R-01..R-10` defaults. They are confirmed as of Dec 27, 2026; implement them at the relevant phase gate rather than encoding prototype contradictions.
2. **Stop losses and secure for mobile** (from earlier steps 1–2): back up/close open APIs, auth + org/role checks on every route, no delete erasing others' attendance, no assignment deletion on exit, no paid-day re-pricing, reject duplicate invoices, block exited-user login and demoted-role tokens.
3. **Fix current-contract mismatches cheaply** if the web app stays in use during the build: validation errors from C11, role creation code mapping, client required fields, assignment end dates, exit reason mapping, CSV quoting. These are small and make the API testable.
4. **Extend the schema and services** in the agreed order: placements → attendance days + changes → pay run/lines + advance ledger → invoice lines + payments → request/approval + leave/expense/timesheet/query/profile-change → activity/files/step-up/preferences. Start fresh on PostgreSQL 16 with seed/fixture data; no legacy migration or opening pay run is required (Q1 no old data). Integrate the confirmed pay/bill policy (`PLT-05`) and `SUPERVISOR` role.
5. **Publish the mobile API contract** (capability manifest, action envelopes, idempotency, per-row results, server status rules, masked reads, file endpoints, step-up) with contract tests; only then start Android screens.
6. **Build Android in waves**: (a) auth, capabilities, chat shell, masking, error/retry, files; (b) overview, find person, attendance mark/correct/report (offline attendance first); (c) payroll summary, payslip, mark paid/adjustment, advances; (d) invoices, client payments, outstanding (Viewer role and billing in Android v1 per Q3); (e) employee requests + approvals + activity/notifications; (f) settings, step-up, settlement. Each wave behind a server capability flag; v1 chat is the deterministic task router (OD-13).
7. **Pilot one month on the new system**: validate one canonical fixture month and one live pilot month across payslip, summary, mark-paid, invoice and FnF against the confirmed rules; hard-fail on any mismatch. No old/new reconciliation or legacy data migration is required (Q1); implement the finalized configuration and distribution defaults before pilot.

## 9. Decisions and finalized defaults (updated Dec 27, 2026)

The product and delivery questions raised by the UI are answered below. These are the baseline for schema/API; the same decisions are in [HLD Section 2.4](HLD%20-%20Payroll%20Android%20Extension.md). Monetary policy is versioned in `PLT-05` and snapshotted on pay runs, invoices and settlements.

**Confirmed decisions**

| ID | Decision | What it changes |
| --- | --- | --- |
| OD-01 | `SUPERVISOR` is a first-class database role with full, organisation-wide visibility of salary and invoice data. Existing supervisor flow capabilities remain (mark/correct attendance, approve requests, find person, payroll summary, invoices, ask payroll admin); unlisted writes (mark paid, give advance, exit, delete) stay denied unless later changed. | Role model, add-person options, permission matrix, list/report scope |
| OD-02 | Pay rule: Present = 1, WFH = 1, Half-day = 0.5, Absent/unpaid leave = 0; paid leave/holiday only where explicitly configured; allowances prorated by the same day fraction; overtime disabled. One server rule for payslip, summary, mark-paid, FnF and adjustments. | Pay policy, one pay calculation across screens |
| OD-03 | Billing rule: same day fractions as pay; billable allowances only where client contract includes them, prorated; GST 18% on subtotal; contract/rate overrides held as policy/rate data. | Invoice line rules, preview, client contracts |
| OD-04 | Before pay-run lock, authorised Supervisor/Admin may correct with append-only history. After lock, Admin only via adjustment with step-up: unpaid differences next pay run; billed differences credit note/next invoice adjustment. No silent edits. | Attendance locks, adjustments, history |
| OD-05 | Users with history are archived/deactivated, never hard-deleted; hard delete only zero-history test accounts. Exit defaults to last working date, ends placements on that date and blocks access afterwards; final documents via secure access; FnF separate. | Delete/exit flows, access timing, placement end |
| OD-06 | Attendance is the source of truth for pay/billing. Timesheet is evidence and may request an attendance change; Supervisor/Admin approval required; approved change appends `AttendanceChange`. | Timesheet model, approvals, pay source of truth |
| OD-07 | Configurable leave types with balances; Supervisor approves own team, Admin override; approved leave writes attendance through a recorded change; only explicitly paid leave types affect payroll; unpaid leave not billed unless contracted. Entitlements/accrual/carry-forward are configuration. | Leave ledger, approvals routing, pay/bill policy |
| OD-08 | Reimbursement claims (employee spent, company pays) and recoverable/shared expenses (company recovers from salary/FnF) stay separate records/lines and are never netted together. Reimbursement requires approval; recovery derives from approved items, not every attendance day. Categories, limits, receipts and payout channel are configuration. | Expense schema, FnF, pay lines |
| OD-09 | Advance client/project allocation optional; single outstanding ledger across advances; automatic recovery from next pay run with configurable cap (finalized R-06: 25% of gross per run); FnF settles remainder; zero interest. | Advance and repayment ledger, pay line, balance card |
| OD-10 | Supervisor may record client payments with audit logging. Mechanics (finalized R-02): partial payments allowed; overpayment rejected including final settlement; reference unique per client; reversal by compensating payment/credit note; Net 30 default due date unless contract overrides; lifecycle `GENERATED → PARTIALLY_PAID → PAID` plus `VOID`/`OVERDUE`. | Invoice status/payment schema, outstanding calculations, audit |
| OD-11 | Device biometric with server-verified hashed PIN fallback; rate-limit/lockout; Admin/re-auth reset. Step-up gates money movement, payroll finalisation, destructive actions, post-lock corrections, bank/ID changes. Amounts hidden by default behind `Show amounts` (local reveal of server-authorised values), reset on sign-out; server-side masking/authorisation; all roles see only allowed data. | Auth/step-up model, every sensitive screen, Android Keystore |
| OD-12 | v1 languages English + Hindi; push + in-app notifications in v1, email optional; Admin-only organisation detail edits; notification text excludes amounts/PII; sign-out wipes local chat, cache, offline roster, drafts and tokens. | Preferences, localization, notification, shared-phone UX |
| OD-13 | v1 chat is a fixed capability-driven task router (no LLM); offline writes only authorised attendance capture; cache only roster/draft data; payroll, billing, approvals and documents require network; conflicts reject changed rows and show server values. | Android architecture, API contract, test/security scope |

**Delivery decisions**

| ID | Decision | Effect |
| --- | --- | --- |
| G1 | Long-running Node service; managed PostgreSQL 16 (backups/PITR); private S3-compatible object storage; separate outbox worker; India region; Firebase Cloud Messaging. | Runtime, database, files, worker, push |
| Q1 | No old/production data exists. Fresh start on PostgreSQL with seed/fixture data; no legacy migration, opening pay run or old/new reconciliation. | Migration scope |
| Q2 | Baseline accepted: email or mobile number + password login; personal or shared Android devices with sign-out wipe; offline-tolerant attendance. User/site counts, email/phone coverage, min Android version and network/device survey remain sizing inputs. | Auth, device/test planning |
| Q3 | Android v1 includes billing/invoicing and the Viewer role. Distribution channel and first pilot site still to be confirmed. | Mobile v1 scope/release |

**Finalized configuration/rollout defaults (Dec 27, 2026; no open decisions remain)**

| Ref | Finalized default | Architecture effect |
| --- | --- | --- |
| R-01 | Project is the site boundary (no separate `Site` in v1). Supervisor keeps org-wide salary/invoice read (OD-01), prototype flow capabilities plus audited client-payment recording (OD-10), approvals scoped to placements where the Supervisor is `supervisorId`; all unlisted writes stay denied (invoice create/void, role/rate edit, person create/archive/delete/exit, mark paid, advances, policy config, business overview). One attendance shift per person/date in v1 (`shiftNo=1`); `UserScope` stays extensible. | Capability/scope matrix, `UserScope`, placements, list/report scope |
| R-02 | Default payment term Net 30 (issue date + 30 calendar days) unless project/contract terms override; `OVERDUE` when past due with balance > 0. Partial payments allowed; overpayment rejected including final settlement; payment reference unique per client; credit notes system-numbered sequentially per org/FY (`CN-YYYY-YY-NNNN`), immutable and linked to invoice/line; reversal via compensating payment/credit note. | Invoice due date/status, payment constraints, overdue job |
| R-03 | 4-digit numeric PIN (matches prototype), hashed server-side; lockout after 5 consecutive failed attempts for 15 minutes (or until Admin/re-auth reset); counter resets on success/reset; BiometricPrompt preferred with PIN fallback; values policy-configurable. | Step-up credential, verify endpoint, Android `PinPad`/`StepUpSheet` |
| R-04 | Leave types Admin-configured; each new type defaults to zero opening balance, `paid=false`, no accrual/carry-forward until configured; paid/billable leave only where type/contract explicitly enables it; approval writes ledger + attendance change. | `LeaveType`, leave ledger, `REQ-02`, pay/bill policy |
| R-05 | Receipt required for every reimbursement claim; categories and optional per-category/per-claim limits Admin-configured; paid through next payroll run by default (or enabled direct bank payout), including at FnF; never netted with recoveries; recovery only from approved items. | `ExpenseClaim`, `ExpenseRecovery`, pay line items, uploads |
| R-06 | Advance recovery cap defaults to 25% of gross pay per pay run (policy-configurable 0–100%); automatic recovery from next pay run over a single outstanding ledger; zero interest; no waiver except Admin adjustment with step-up/audit; FnF settles full remainder. | Advance ledger, pay-line recovery, settlement |
| R-07 | Push + in-app on by default; email optional and off by default; non-critical categories user-toggleable while security/account and money-movement confirmations stay on; no amounts/PII in notification text; Admin-only editable org fields = name, legal name, address/city/state/PIN/country, GSTIN, logo, org settings. | Preferences, organisation, notifications, settings |
| R-08 | G1 India-region topology fixed; separate staging/prod provider projects, managed PostgreSQL 16 with PITR/backups, private S3-compatible bucket, FCM project, domain/TLS and secret-manager credentials are pre-staging provisioning tasks, not open design choices. | Deployment, secrets, files, push, backup/DR |
| R-09 | Baseline email or mobile + password, personal/shared devices with sign-out wipe, offline-tolerant attendance; planning floor minSdk 26 (Android 8.0), 390×844 layout reference; counts/coverage/device survey are pre-pilot inputs that can raise the floor or resize testing. | Auth, Android build config, pilot sizing/test plan |
| R-10 | Pilot on Play internal/closed testing; production on Play closed/open track after pilot sign-off; MDM/APK only if client requires. First pilot site = first live client/project onboarded in the pilot, chosen by Admin at pilot start. | Release/signing pipeline, pilot plan |

## 10. Coverage and limits

- **Parsed:** `index.html`, README, 4 playable HTML, 4 workflow-map HTML, 56 use-case HTML, `5-source/canvas.json` metadata; flow JSON and rendering script in the playables (review/PIN/file/server-confirm logic).
- **Counts checked by script:** 46 role-flows / 32 unique tasks; 13 New-marked role-flows / 12 unique New tasks; 23 review gates; 5 PIN flows; 9 file-output flows; 21 referenced existing features of 24. All `[placeholder]` values resolve within their flow; all `option>flow` branches exist (no broken branch found). Arithmetic in section 2 recomputed; result table above.
- **Compared read-only against current code:** schema (`prisma/schema.prisma`), employee/user/client/project/role/assignment schemas and services, attendance service/actions, exit/delete/payroll/payment/invoice routes, invoice summary route, CreateInvoice, FullAndFinal, Advances, role/auth config. Earlier RUN findings are cited from the two prior documents, not re-run. Dependency manifest, lockfile, installed versions, build, typecheck, audit, auth/API guards and Next.js 16 proxy/route-handler docs were also checked for section 11.
- **Not done:** no browser clicks, no Android click-through or Android SDK/Gradle build (no Android project exists), no new database/server run, no visual/pixel or accessibility audit of the PNGs, no security penetration test. The current app typecheck and production build fail (section 11); the installed dependency tree came from a clean `npm ci` and was validated for feasibility only. Mock data in the prototypes is inconsistent (section 2), so demo figures should not be copied into API fixtures; build one canonical fixture month and test all screens against it.
- **Recommendation:** add the section 6 records/rules to the earlier data design before any Android API is written; update the prototype's sample numbers and exit/delete/invoice/mark-paid copy to the confirmed decisions in section 9 using one canonical fixture month; implement the finalized R-01..R-10 defaults at their gates; and pass the dependency/security/deployment gates in section 11 before Android screen work starts.

## 11. Dependencies, feasibility and compatibility

**Verdict (Dec 26, 2026).** The existing Next.js stack can serve the Android client, but the current repository is **not ready** to host it. A clean install and Prisma validation pass; the app still fails its own typecheck and production build; `npm audit` flags 13 advisories including a critical `next` issue; and the database, auth and API layers do not meet the mobile requirements in sections 6–7. There is no Android project in the repository: Android compatibility is an API-contract and dependency decision, not a migration of existing app code. This is feasible in phases after the four build errors, security baseline, database move and auth/API design are completed.

### 11.1 Checks run in this pass (RUN · Dec 26, 2026)

Environment: macOS arm64, Node `v24.2.0`, npm `11.7.0`. Repository state: existing untracked analysis/prototype files only; no application code changed for this check.

| Command | Result | Evidence | What it means |
| --- | --- | --- | --- |
| `npm ci --no-audit --no-fund` | Pass; 431 packages added (758 MB on disk), Prisma Client 6.19.3 generated | Install log; `postinstall` runs `prisma generate` | `package-lock.json` is installable; no lockfile drift. Installer warns `package.json#prisma` config is deprecated for Prisma 7. |
| `DATABASE_URL=file:./dev.db npx prisma validate` | Pass | “The schema at prisma/schema.prisma is valid” | 11 models, 9 enums, SQLite provider, 16 migrations; no `.env` is tracked and the command needs a supplied `DATABASE_URL`. |
| `npx tsc --noEmit` | **Fail** | 21 error lines, all in `src/app/projects/add/page.tsx` lines 4–22 | File contains literal `\"` escaped quotes inside TSX (`import { useRouter } from \"next/navigation\";`), so it is not valid TypeScript/JSX. |
| `DATABASE_URL=file:./dev.db AUTH_SECRET=... npm run build` | **Fail (exit 1)** | Turbopack reports 5 errors | Same `src/app/projects/add/page.tsx` parse failure plus duplicate `StatCard` declarations in `dashboard/admin/page.tsx:89`, `dashboard/employee/page.tsx:49`, `dashboard/view-only/page.tsx:49` (each also imports `StatCard` at line 6). No production build exists to deploy. |
| `npm audit --omit=dev` | **13 advisories: 1 critical, 11 high, 1 moderate** | Direct: `next` (critical), `prisma` (high), `zod` (high), `xlsx` (high, no fix) | See 11.3 for fixes. Audit is a point-in-time result; re-run after upgrades. |
| Repository inspection | No Android project, Gradle files, manifest, tests, CI config, upload/PDF/storage/FCM code | `find` / `git ls-files`; `package.json` has only dev/build/lint/Prisma scripts; `public/` has only default SVGs | Android is greenfield; test and release automation must be added; file and notification features have no backend dependency installed. |

`node_modules` and build output were generated only for this check, then removed; they are not source deliverables. There is no `.env` in the repository; NextAuth uses `AUTH_SECRET` at runtime and Prisma uses `DATABASE_URL`. Login page also displays the seeded demo credentials (`src/app/login/page.tsx:5-18`, `README.md`), which must not ship to a pilot.

### 11.2 Current dependency map (LOCK/CODE)

| Area | Package/version resolved in `package-lock.json` | Used for | Compatibility finding |
| --- | --- | --- | --- |
| Runtime | Node 24.2.0 (not pinned), Next 16.2.12, React 19.2.4, React DOM 19.2.4 | Web app, route handlers, server actions | Next requires Node >=20.9; Prisma requires >=18.18: runtime versions are compatible. No `engines` or `packageManager` field pins them. Next 16.2.12 has a critical advisory; current baseline does not build. |
| Auth | `next-auth` 5.0.0-beta.32 (caret), `@auth/prisma-adapter` 2.11.3 | Credentials + JWT cookie session in `src/lib/auth.ts`, `src/lib/auth.config.ts` | Beta dependency. Adapter is installed but has **zero imports** (`grep` across `src`, `prisma`, `scripts`). JWT session and credential form are web-oriented; no native token/refresh/revocation or step-up model. |
| Database | `prisma` and `@prisma/client` 6.19.3, SQLite (`prisma/schema.prisma:6`), 16 migrations | All persistence | Schema validates; suitable for local prototype only. Production target is managed PostgreSQL 16 (G1) with a fresh-start schema and no legacy data (Q1). SQLite cannot provide the PostgreSQL exclusion constraint proposed for non-overlapping placements. Current monetary fields are `Float` throughout (`schema.prisma:40-41,70,159-162,271-277,331-334`). |
| Validation | `zod` 4.4.3 | Request/domain validation in 9 files | Works as a server dependency; advisory applies to <4.6.6; wanted version is 4.6.7. Do not share Zod code directly with Kotlin; put the contract in OpenAPI. |
| Password hashing | `bcryptjs` 3.0.3 | Login compare and create/update user hashing | Compatible; pure JS. Needs login/step-up rate limiting and lockout, which are not present. |
| Spreadsheet | `xlsx` 0.18.5 | `UserManagementPanel.tsx` import/export and `api/google-sheet/route.ts` | High advisory with **no fix available**. Used on untrusted downloads/uploads and in an unauthenticated route; replace/isolate and enforce size/time limits. |
| UI helpers | `@tanstack/react-virtual` 3.14.9; `react-hook-form` 7.83.0; `@hookform/resolvers` 5.5.7; `dotenv` 17.4.2 | Virtualized user list; form libraries; seed env loading | `react-hook-form` and `@hookform/resolvers` have **zero imports**; `dotenv` is seed-only; virtualizer is used once. Unused web packages add audit surface and should be removed. None are needed by Android. |
| Dev toolchain | TypeScript 5.9.3, ESLint 9.39.5, `eslint-config-next` 16.2.12, Tailwind 4.3.3, `@tailwindcss/postcss` 4.3.3, `tsx` 4.23.1 | Typecheck/lint/build/styles/seeding | No test runner, no test files, no test script, no CI config. `eslint-config-next` must track the Next upgrade. |
| Missing backend dependencies | — | Required by sections 6–7 | No PostgreSQL connector/schema (Prisma provider switch), object storage SDK/upload handling, PDF generator, safe CSV writer, FCM Admin SDK, job queue/outbox worker, rate limiter, structured logging/request IDs, OpenAPI tooling, test framework. |
| Android dependencies | **NOT IN REPO** | Native client | No Gradle/SDK/manifest; all Android libraries are greenfield choices (11.6). The UI/UX package has no runtime dependency on this repository and vice versa. |

**Dependency graph of the prototype package (CODE/RUN).** The four playables, workflow maps and 56 use cases are self-contained HTML/CSS/vanilla JS with inline flow JSON and mock server delays. A URL scan found no external `http(s)` references and no network calls in the playable logic; README states “No internet needed”. They cannot be imported by Android and are not a UI dependency; use them as behaviour/visual specification only. The browser cookie/session path (`next-auth/react` + middleware) is also web-only; Android must not call Next.js server actions (`src/features/*/actions.ts`, `"use server"` in 6 files).

### 11.3 Security and upgrade findings (RUN)

`npm audit --omit=dev` on the lockfile returned:

| Direct package | Severity | Current range / fix | Required action |
| --- | --- | --- | --- |
| `next` | **Critical** | 9.3.4-canary.0–16.4.4; fixed in 16.5.3 (also clears high transitive `postcss`/`sharp` findings) | Upgrade Next and `eslint-config-next` to 16.5.3 or later, regenerate Prisma/Next build, and re-run build + audit. Do not ship 16.2.12. |
| `prisma` (CLI/config chain: `@prisma/config`, `deepmerge-ts`, `effect`) | High | Fix listed as Prisma 7.10.1 (major); installer also prints an 8.0.1 update notice | Plan a controlled Prisma major upgrade alongside the PostgreSQL move; `package.json#prisma` must move to `prisma.config.ts` before Prisma 7. Do not mix this with the schema rewrite without migration tests. |
| `zod` | High | <4.6.6; raise to 4.6.7 (minor update under existing `^4.4.3`) | Update lockfile and re-run validation/contract tests. |
| `xlsx` | High | All versions; **no fix** | Remove from request paths; replace with a maintained parser for spreadsheet upload/import, or run in an isolated worker with strict file size, cell count and timeout limits. Do not expose the current unauthenticated `/api/google-sheet` route to mobile. |
| Transitive: `fast-uri`, `nanoid`, `semver`, `source-map-js` | High/moderate | Audit lists fix available | Apply lockfile updates after direct upgrades; review lock diff; add `npm audit` as a CI gate. |

Also: `next-auth` is a beta/prerelease line and its range uses `^`; pin exact versions in lockfile for release builds. The repository has no `.github` CI, no test script and tracked `dev.db`/`prisma/dev.db`; before a pilot, add CI gates and remove runtime database files from deploy artifacts. `npm ci` added 431 packages / 758 MB for 528 lockfile entries; pruning unused web deps and avoiding duplicate UI libraries reduces the maintenance and audit surface for the mobile backend.

### 11.4 Compatibility matrix: Android requirements vs current backend

| # | Android/extension requirement (sections 6–7) | Current evidence (CODE/RUN) | Compatibility | Required bridge |
| --- | --- | --- | --- | --- |
| 1 | Versioned JSON API with stable envelopes/errors | Route handlers exist, but 15 non-auth route files export 21 method handlers with mixed raw Prisma/NextResponse shapes; future feature code uses server actions for web | **Partial** | Add `/api/mobile/v1`; define envelope, error codes, pagination, date/money formats, OpenAPI 3.1; keep server actions for web only. |
| 2 | Login (email or mobile + password baseline, Q2), refresh, logout, revocation, per-device sessions | Auth.js credentials + stateless JWT cookie (`auth.config.ts:20,64-79`); `authorize` checks email/password only; no refresh/revocation; exited/inactive user check missing; middleware covers only `/login` and `/dashboard/:path*` (`src/middleware.ts:7`) | **Incompatible as-is** | Add mobile auth endpoints with short-lived access token + rotating, revocable refresh sessions; check active employment/account status; re-read role/scope from DB; add device/session table. |
| 3 | Role, organization, site/team/own scopes | `Role` enum has SUPER_ADMIN, ADMIN, EMPLOYEE, VIEW_ONLY_ADMIN (`schema.prisma:176-181`) — no SUPERVISOR; only 2 of 21 API methods call `auth()` (exit line 26, payments line 7); org filtering absent on most reads; guards used only in attendance/users/employees actions | **Incompatible** | Add `SUPERVISOR` role per OD-01 plus capability matrix/scope fields; enforce server-side on every route including Supervisor salary/invoice audit; 403 error contract; tests for each role. |
| 4 | Step-up PIN/biometric for money/sensitive actions (OD-11) | No PIN, step-up, device or rate-limit model in schema or code; prototype accepts any 4 digits (INFERRED from UI) | **Incompatible** | Add hashed credential/step-up grant table, attempt lockout/reset, action binding; Android BiometricPrompt + server-verified PIN; finalized R-03 sets 4-digit PIN and 5-attempt/15-minute lockout. |
| 5 | Records for payslip, pay run/lines, leave, expense, timesheet, requests, payments, activity, files | Schema has 11 models and 9 enums (11.1); no pay run, pay line, leave, expense claim, timesheet, request, payment, attachment, notification or settings records (`NOT IN APP`) | **Incompatible** | Build schema per earlier design + section 6; migrations from empty (Q1: no legacy data), constraints, indexes. |
| 6 | Concurrent multi-user writes and DB-enforced history rules | SQLite single-file provider (`schema.prisma:6`); no PostgreSQL exclusion constraint; no partial unique indexes for live invoice lines; current `@@unique([employeeId,date])` blocks multiple shifts (`schema.prisma:137`); destructive deletes still exist | **Incompatible for production** | Move to PostgreSQL 16+ (G1 confirmed); add raw SQL constraints/partial indexes; change uniqueness to include shift; restrict deletes; no legacy data to convert (Q1). |
| 7 | Money exactness (whole paise, server-calculated) | All rates/amounts are `Float` (`schema.prisma:40-41,70,159-162,271-277,331-334`); JS/client invoice totals accepted by `/api/invoices` | **Incompatible** | Store integer paise (BigInt/Decimal) or agreed exact type; no legacy values to convert (Q1), seed fixtures in paise; server computes all totals; API sends minor-unit numbers/strings with explicit contract. |
| 8 | IST date-only work dates, IST month boundaries, future-date rules | Dates are `DateTime` timestamps; 157 Date/UTC-related matches across `src`; API uses `Date.UTC`/UTC getters (`api/invoices/summary/route.ts:12-13`, `api/payroll/payments/route.ts:30-33`, `api/payroll/route.ts:5-11`); no future-date guard in attendance schema | **Incompatible** | Store work date as IST date-only (or canonical UTC date marker with documented rule); calculate “today”/month boundaries in Asia/Kolkata; test midnight/month-end. |
| 9 | Idempotency + per-row results + offline retry | No idempotency key/log/version fields; bulk attendance not transactional/silently skips rows (earlier tests); Attendance has `updatedAt` but no optimistic version/change history | **Incompatible** | Add idempotency table/unique action ID, row-level batch result contract, version/ETag checks, attendance change history; Android Room/WorkManager queue uses same keys. |
| 10 | Server-generated PDFs, attendance/payroll CSVs, receipt upload and signed file access | `public/` has only default SVGs; no upload route, storage SDK, PDF library or signed URLs; CSV built in browser for reports; xlsx used for export | **Incompatible** | Add object storage (S3-compatible) with scoped signed URLs, server PDF/CSV generator, multipart receipt upload limits; Android FileProvider/CameraX/photo picker. |
| 11 | Push notifications, activity feed, preferences, audit | No FCM/queue/outbox/notifications/preferences schema; `EmployeeAuditLog` covers only employee CRUD and is deleted with user in code paths (earlier findings) | **Incompatible** | Add append-only activity/event table, transactional outbox + worker, FCM device-token/preferences tables; Android FCM channels + read state. |
| 12 | Production build and deployability | `npm run build` fails; no CI/tests; no deploy config; SQLite file and local disk conflict with serverless/multi-instance deployment; no background worker | **Blocked** | Fix 4 compile files; add CI (lint, typecheck, build, tests, audit); provision G1 long-running Node service + managed Postgres 16/storage/outbox worker in India region; document runtime. |
| 13 | Native Android UI reuse | Web UI is React 19/Tailwind 4 with client components and server actions; no shared Kotlin/Compose code; prototype is fixed 390×844 browser HTML/JS | **Not reusable** | Treat web UI as behavioural reference; implement Compose Material 3 UI against design tokens/spec; keep web session/API adapters separate. |
| 14 | Spreadsheet/Google Sheet import parity | `api/google-sheet/route.ts` has no auth, fetches URL, parses with vulnerable xlsx, returns raw rows; UI import is client-side XLSX read | **Partial / unsafe** | Replace parser, add auth + Google OAuth/signed upload, server-side dry-run/preview API; enforce file/row/size limits; test formula/CSV injection cases. |

### 11.5 Feasibility by capability

Sizes are indicative engineering effort (S = small, M = medium, L = large), not calendar estimates; no team size or deadline was provided.

| Capability | Technical feasibility | Size | Main dependencies / blockers | Main risk |
| --- | --- | --- | --- | --- |
| Baseline repair + dependency security | **High** | S | Fix `projects/add` quotes and 3 duplicate `StatCard` definitions; upgrade Next ≥16.5.3, Zod 4.6.7, remove unused packages, replace/isolate xlsx, add CI | Hidden type errors may appear once parse errors are fixed; Prisma major is separate |
| Move SQLite → PostgreSQL + target schema | **High** | L | Confirmed policies (section 9), PostgreSQL 16+ (G1), Prisma upgrade/migrations from empty, constraint SQL; no legacy data/backfill (Q1) | Policy/schema correctness; no historic data to reconcile, but canonical fixture must prove money/date rules |
| Mobile auth, refresh/revocation, step-up | **High** | L | Session/device/credential tables, rate limiting, email/password reset policy, Keystore/BiometricPrompt | Shared phones and password/PIN reset are product/ops processes, not just code |
| Mobile API v1 + OpenAPI contract | **High** | M–L | Auth/RBAC layer, envelope/error standard, idempotency, pagination, canonical fixtures | Scope growth; must not duplicate calculation logic from web |
| Attendance online + offline batch | **High** | L | Placement/day/change schema, idempotent batch endpoint, Android Room + WorkManager | Conflict resolution and stale roster at gate; test lost-response and double-submit |
| Payroll + advances + expenses | **Medium** | L | Confirmed OD-02/08/09 pay, expense and advance rules + ledgers + pay runs; server-calculated | Policy/config values (leave types, expense limits, recovery cap) and fixture precision; schema can start |
| Invoices + client payments + outstanding | **Medium** | L | Confirmed OD-03/10 billing/tax/payment rules, invoice lines, payment ledger, credit note, duplicate guards, Supervisor audit | Finalized R-02 payment terms/overpayment/credit-note rules; contract overrides; Supervisor visibility/audit |
| Requests/approvals/leave/timesheet/query | **Medium** | L | Confirmed OD-06/07 request/time rules, configurable leave/expense types, routing/scope, notification/outbox | Configuration values (entitlements/limits), broad UI scope |
| Files/PDF/settlement/receipts | **High** | M | Object storage, signed URLs, PDF/CSV generators, upload limits, retention | PII/legal retention and mobile network reliability |
| Notifications/activity feed | **High** | M | Activity table, transactional outbox, worker, FCM project + device tokens, preferences | Token lifecycle, duplicate sends, PII in notification payloads |
| Chat-first shell / action router | **High** | M | Capability manifest endpoint, deterministic keyword routing (OD-13 no LLM), task state restoration | Deterministic task coverage and offline attendance state; capability drift across roles |
| Android app foundation | **High** | M–L | Greenfield Gradle/Compose project, OpenAPI client, auth/session, design system, CI/release pipeline | No Android project exists; Play services/Firebase config and device coverage must be set up |
| End-to-end pilot | **Medium** | L | All above + canonical month fixture + pilot month validation + security sign-off | Finalized defaults (R-01..R-10) are implemented; provider provisioning and baseline repair are the schedule risks; no legacy data risk |

**Execution feasibility judgement.** Backend/API work is technically straightforward on the chosen stack except for the database move and auth/step-up security design. Product rules and the R-01..R-10 defaults are now confirmed in section 9; remaining non-technical work is provider provisioning and pilot sign-off. The main technical blockers remain the untested/broken baseline, fresh PostgreSQL schema/constraints and mobile auth/idempotency/offline design. Android implementation is standard native work with no legacy code, but offline attendance, secure files and push require deliberate backend contracts before the first Compose screen is started. The safest path is to stabilize the backend first, publish OpenAPI, then build Android thin vertical slices.

### 11.6 Recommended target dependencies and boundaries

**Backend (keep/replace/add).**
- **Keep:** Next.js App Router Route Handlers on Node runtime, Prisma (after upgrade), Zod server validation, `bcryptjs` (or equivalent maintained hasher), NextAuth/Auth.js only for the existing web cookie session until it is unified or retired.
- **Patch now:** Next/`eslint-config-next` to ≥16.5.3; Zod to ≥4.6.7; remove unused `@auth/prisma-adapter`, `react-hook-form`, `@hookform/resolvers` unless adopted; replace/isolate `xlsx`; regenerate lockfile; add `engines`/`.nvmrc` and CI.
- **Plan with the PostgreSQL move:** Prisma 7.10.1+ (or current stable, after testing), PostgreSQL 16+ managed instance, integer paise (`BigInt`/`Decimal`) and date-only work dates, constraints in SQL migrations. Do not keep SQLite for multi-device production.
- **Add for mobile:** API version prefix `/api/mobile/v1`, OpenAPI 3.1 contract, mobile session/refresh/device tables, step-up credential table, idempotency key table, capability/scope service, rate limiter, structured request logging and error IDs.
- **Add for files/async:** S3-compatible object storage (private bucket, server-side encryption, short-lived signed URLs), server PDF generator, safe CSV writer, transactional outbox + separate worker/scheduler (G1 topology confirmed; queue implementation chosen during provisioning), FCM Admin SDK.
- **Add for quality:** test runner and integration tests against PostgreSQL (no framework currently); contract tests generated from OpenAPI; CI gates for typecheck/build/lint/tests/audit; staging seeding separate from demo credentials.
- **Deployment decision (G1 confirmed Dec 27):** long-running Node service + managed PostgreSQL 16 with PITR + private S3-compatible storage + separate outbox worker in India region + FCM. Provider accounts/projects/credentials are pre-staging provisioning tasks under finalized R-08. Current SQLite file/local disk/no worker remain demo-only.

**Android (proposed, NOT IN REPO).**
- Kotlin + Jetpack Compose + Material 3 on a greenfield Gradle project; finalized R-09 sets planning floor minSdk 26 (Android 8.0) and 390×844 as layout reference, not a runtime constraint; the field-device survey is a pre-pilot input that can raise the floor; target the Play-required API level at release.
- Networking/contract: Retrofit + OkHttp + kotlinx.serialization (or Ktor client) with an OpenAPI-generated client or hand-written client plus contract tests; no server actions, cookies or HTML scraping.
- Architecture: single-activity Compose, Navigation Compose, ViewModel + coroutines/Flow, DI (Hilt/Koin), multi-module `:app`, `:core:network`, `:core:database`, `:core:designsystem`, feature modules; offline Room + DataStore, WorkManager sync queue with the server idempotency key.
- Security: Android Keystore-backed token/DB key storage, BiometricPrompt + server-verified step-up, no plain PIN/token in logs, clear caches on sign-out; FCM device token registration; optional Play Integrity if risk policy requires it.
- Media/files: CameraX or Android photo picker for receipts, FileProvider for sharing generated PDFs, PDF viewer via system intent, Coil for images; keep PII out of crash/log payloads.
- Quality/ops: JUnit/MockK/Turbine/MockWebServer, Compose UI tests, crash reporting with redaction, CI to build/lint/test and produce signed release artifacts; pin library versions in a Gradle version catalog at project start because no Android tooling exists today.

### 11.7 Dependency critical path and gates

```text
Fix 4 compile files + dependency security baseline
  -> provision G1 deployment (India-region Node + PostgreSQL 16 + private storage + worker/outbox + FCM)
  -> lock auth/session/step-up + RBAC/scope contract (SUPERVISOR role per OD-01)
  -> implement confirmed policy (OD-02/03/04/08/09) + schema migrations from empty (constraints, paise, IST dates; no legacy data per Q1)
  -> publish OpenAPI v1 + capability manifest + idempotent batch/idempotent writes
  -> backend vertical slices with tests
  -> Android foundation -> feature waves (auth -> attendance offline -> pay -> invoices -> requests -> files/push)
  -> canonical fixture month + one-month pilot validation (no legacy migration)
```

**Go/no-go gates before Android screen work:**
1. **Build gate:** clean `npm ci`, `prisma validate`, `tsc --noEmit`, `next build`, lint and tests pass in CI. Currently fails on the 4 files in 11.1.
2. **Security gate:** no unresolved critical/high audit findings with fixes; `xlsx` removed/isolated; unused dependencies pruned; demo credentials removed from release; all `/api/mobile/v1` routes enforce auth + capability + org/scope, including authenticated/audited Supervisor salary/invoice/payment access; login/step-up rate-limited.
3. **Data gate:** PostgreSQL migrations replay from empty (Q1: no old/production data, so no legacy conversion or opening balances); paise/date serialization tested; uniqueness/partial-index/exclusion constraints tested; tracked local SQLite files excluded from deploy.
4. **Contract gate:** OpenAPI 3.1 published with canonical month fixture built to confirmed OD-02/03 policy; idempotency and lost-response tests pass; server computes every amount/status rule consistently across payslip, summary, mark-paid, invoice and FnF.
5. **Android gate:** empty Compose app builds in CI against staging, obtains token/refresh/step-up, performs one idempotent attendance batch, receives one push and shares one server PDF; accessibility and large-text pass.
6. **Pilot gate:** confirmed decisions and finalized R-01..R-10 defaults implemented; provider provisioning and pilot-site setup complete; one pilot month validated against the canonical rules; backup/rollback and retention policy approved.

**Not recommended:** building Android against server actions or prototype HTML; starting offline attendance before server idempotency/versioning; moving schema with Prisma major and business-rule changes in one unverified migration; treating `npm audit` as the only security review; shipping SQLite/local disk or demo seeds.

### 11.8 Limits of this feasibility check

- `npm ci`, schema validation, typecheck, build and audit were run; **the build failed**, so no runtime/API behavior, performance or database migration was exercised in this pass. Earlier RUN findings remain the source for tested code behaviour.
- No Android SDK/Gradle build or device test was possible because no Android project exists in the repository. No load test, penetration test, license review of 528 transitive lock entries, cloud cost estimate, or effort-in-days estimate was done.
- `npm audit` is a snapshot at Dec 26, 2026; versions and advisories change. Re-run it after every dependency change and before release.
- Build output and installed `node_modules` created during this check were removed after verification; the repository has no `.gitignore`, so do not stage them if rerun.

## Appendix A: Task inventory (role, flag, current ref)

| Role | Flow | Group | Ref | Marked New |
| --- | --- | --- | --- | --- |
| Payroll admin | Business overview | Overview | F02, F03 | no |
| Payroll admin | Add a person | People | F05 | no |
| Payroll admin | Import a spreadsheet | People | F06 | no |
| Payroll admin | Find a person | People | F04, F07 | no |
| Payroll admin | Exit an employee | People | F08, F09 | no |
| Payroll admin | Delete a user | People | F04 | no |
| Payroll admin | Add a client | Work setup | F10 | no |
| Payroll admin | Add a project | Work setup | F11 | no |
| Payroll admin | Add a job role and rates | Work setup | F12 | no |
| Payroll admin | Assign people | Work setup | F13 | no |
| Payroll admin | Mark attendance | Time | F14 | no |
| Payroll admin | Correct a day | Time | F14 | no |
| Payroll admin | Attendance report | Time | F14 | no |
| Payroll admin | Payroll summary | Pay | F15 | no |
| Payroll admin | Mark salary as paid | Pay | F16 | no |
| Payroll admin | Give an advance | Pay | F17 | no |
| Payroll admin | Create an invoice | Billing | F20 | no |
| Payroll admin | Invoices | Billing | F21 | no |
| Payroll admin | Record a client payment | Billing | F22 | **yes** |
| Payroll admin | Approve requests | Requests | New | **yes** |
| Payroll admin | Account and settings | Account | F24 | **yes** |
| Supervisor | Mark attendance | Time | F14 | no |
| Supervisor | Correct a day | Time | F14 | no |
| Supervisor | Attendance report | Time | F14 | no |
| Supervisor | Approve requests | Requests | New | **yes** |
| Supervisor | Ask payroll admin | Requests | New | **yes** |
| Supervisor | Find a person | People | F04, F07 | no |
| Supervisor | Payroll summary | Pay | F15 | no |
| Supervisor | Invoices | Billing | F21 | no |
| Supervisor | Sign out | Account | F01 | no |
| Employee | My attendance | My work | New | **yes** |
| Employee | My payslip | My pay | New | **yes** |
| Employee | Question about my pay | My pay | New | **yes** |
| Employee | My advances | My pay | F17 | **yes** |
| Employee | Apply for leave | My requests | New | **yes** |
| Employee | Claim an expense | My requests | New | **yes** |
| Employee | Send my timesheet | My requests | New | **yes** |
| Employee | My details | Account | F07 | **yes** |
| Employee | Sign out | Account | F01 | no |
| Viewer | Business overview | Overview | F02 | no |
| Viewer | Find a person | People | F04, F07 | no |
| Viewer | Attendance report | Time | F14 | no |
| Viewer | Payroll summary | Pay | F15 | no |
| Viewer | Invoices | Billing | F21 | no |
| Viewer | Clients and projects | Work | F10, F11 | no |
| Viewer | Sign out | Account | F01 | no |
