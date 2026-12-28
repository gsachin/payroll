> **Status: answered Dec 27, 2026 — historical question sheet.** All `OD-01..OD-13` and `G1`, `Q1..Q3` were answered; the confirmed decisions are recorded in [HLD — Payroll Android Extension](HLD%20-%20Payroll%20Android%20Extension.md) §2.4 and [Payroll Chat UI/UX analysis](Payroll%20Chat%20UI%20UX%20analysis%20and%20Android%20build%20requirements.md) §9, and the `R-01..R-10` configuration/rollout defaults were finalized on Dec 27, 2026. The questions and starting proposals below are retained as context only; where a proposal differs from a confirmed decision, the confirmed tables are authoritative. Implementation-level detail is in the draft [LLD — Payroll Android Extension](LLD%20-%20Payroll%20Android%20Extension.md). In particular, `OD-01` made `SUPERVISOR` a first-class role with organisation-wide salary/invoice visibility, `OD-10` allows Supervisor client-payment recording with audit, `Q1` confirmed no old data, and `Q3` confirmed billing/invoicing and Viewer role in Android v1.

Below are the historical questions as originally put, with context. They are retained as context only; all `OD-*`, `G1`, `Q1..Q3` and the `R-01..R-10` defaults are answered/finalized above and in the authoritative tables. Suggestions written below were starting proposals, not the final record.
You can reply by ID, e.g. OD-02: Present/WFH paid, half-day 0.5.... You can also say “use suggested default for OD-xx”.
A. Decisions that block the schema and mobile API
OD-01 — Supervisor role and scope
Context: The prototype has a supervisor persona (“Sam”) who marks/corrects attendance, appears in find-person, payroll summary, invoice views, approvals and “Ask payroll admin”. The current schema only has SUPER_ADMIN, ADMIN, EMPLOYEE, VIEW_ONLY_ADMIN — there is no supervisor role. The HLD also currently treats a project as the site boundary.
Decide:
- Separate SUPERVISOR role, an Admin scoped to sites/teams, or a job-role flag?
- Which projects/sites/people can a supervisor see or edit? Can one supervisor cover multiple projects?
- Can they see other employees’ pay amounts, payroll totals, invoices, client payments, rates or bank/ID details?
- Can they approve leave/expenses/timesheets and correct attendance?
- Is a project the site, or do we need a separate site/team model?
Starting proposal: Dedicated supervisor role scoped to assigned projects/people; attendance marking/correction and request approvals for that scope; pay/invoice visibility only if explicitly intended; no organisation settings or rate setup.
OD-02 — One pay rule
Context: Four screens currently disagree for the same sample month (10 present, 2 half-days, 1 WFH, ₹800/day, ₹1,200 bill rate, ₹100 night + ₹50 other allowance):
- Payslip/payroll summary: ₹8,800 = 10×800 + 2×400
- Mark salary paid: ₹8,000 = half-days excluded
- Full & final: half-days paid at 0.5 plus full allowance; WFH paid as a full day; leave/holiday unpaid
- overtimeRate exists in schema but is never used in pay
Decide:
- Paid statuses and fractions: Present, Half-day, WFH, Leave, Holiday, Absent.
- Half-day: 0.5, 0, or 1?
- Are WFH and approved paid leave paid? Is holiday paid?
- How are night/other allowances calculated on half-days, leave, holiday, WFH?
- Is overtime paid? If yes, what rate/approval?
- Which pay rule is authoritative for payslip, summary, mark-paid, FnF and adjustments?
Starting proposal: Present/WFH = 1, Half-day = 0.5, Absent/unpaid leave = 0; paid leave/holiday only by explicit policy; allowances prorated by the same fraction; overtime off until defined.
OD-03 — One billing rule
Context: The invoice preview and server summary also disagree:
- Prototype preview: ₹14,160 = 10 present × ₹1,200 + 18% GST; excludes half-days, WFH and allowances
- Server summary: ₹17,523 = 10 present + 2 half-days, includes both allowances, then 18% GST (₹14,850 + GST)
- Current invoice has no line-item model and only status GENERATED
Decide:
- Which statuses are billable and at what fraction?
- Are half-days, WFH, leave and holiday billed?
- Are night/other allowances billed to the client, and are they prorated?
- Is GST always 18% on labour + allowances? Any client-specific tax/contract rules?
- Can a client/project override rates or allowances per contract?
- Is overtime billed?
Starting proposal: Use the same day fractions as pay (Present/WFH = 1, Half = 0.5, others per contract); allowances billed only if the contract includes them; GST 18% on the subtotal; client-specific overrides stored as policy.
OD-10 — Client payments and invoice lifecycle
Context: The prototype includes “Record a client payment” and invoice paid/outstanding views, but the database has no payment table, no due date, no credit note and only GENERATED invoice status. The invoice list currently treats paid as zero and outstanding as the full invoice amount.
Decide:
- Who can record payments — Admin/finance only, or scoped supervisor too?
- Are partial payments allowed? Are overpayments rejected, held as client credit, or refunded?
- Must a payment reference be unique? Per client or globally?
- How are payments allocated — selected invoice, oldest outstanding, or manual?
- How are corrections/reversals handled — negative payment, credit note, invoice void?
- Invoice lifecycle: draft → generated → sent → partially paid → paid → overdue → void?
- What are the payment terms/due-date rules, and what receipt/document do clients get?
Starting proposal: Admin/finance only; partial payments allowed; overpayment rejected initially; payment reference unique per client; reversal via a compensating payment/credit note; statuses GENERATED → PARTIALLY_PAID → PAID plus VOID and overdue defined from a due date.
OD-04 — Correcting an already-paid day
Context: Paid days can currently be overwritten, and saving a day sheet can change stored rates. There is no lock or adjustment history. The HLD recommends append-only corrections and adjustments.
Decide:
- May a day be corrected after salary is marked paid?
- Who can correct it — Admin only, supervisor for own site, or workflow approval?
- Until when — same day, before pay run, before month close, or anytime with adjustment?
- How does the difference appear next month — payslip adjustment line, next invoice credit/extra line, or separate adjustment note?
- Should corrections require step-up/PIN?
Starting proposal: Before pay-run lock, authorised supervisor/Admin can correct with history. After pay run, only Admin via an adjustment; unpaid differences appear in next pay run, invoiced differences via credit note/next invoice adjustment. No silent edits.
OD-05 — Exit versus delete
Context: Current exit immediately sets the user inactive and deletes assignment links. Hard delete can erase attendance and audit history. The prototype shows “Delete user” and “Exit employee” as separate flows with a PIN gate, while FnF settlement remains pending.
Decide:
- Is hard delete ever allowed? Should it be limited to test accounts with zero attendance/audit/pay history?
- For normal leavers, should exit archive/deactivate only?
- Does exit take effect on the last working date or immediately on confirmation?
- When are login, assignment and scheduling access blocked?
- Can an exited employee still access final payslip/FnF documents? Through the app or secure download?
- Does exit require FnF settlement to be completed first?
Starting proposal: Never hard-delete a user with history; archive/deactivate only. Delete only zero-history test accounts. Exit defaults to last working date, ends placements on that date, blocks access after it, and keeps final documents accessible securely.
OD-11 — Step-up verification and sensitive visibility
Context: The prototype gates only exit, delete, mark salary paid, give advance and employee profile change with a PIN. It does not gate invoice creation, client payment recording, paid-day correction, import/add employees or settings. The prototype accepts any four digits, has no enrolment, reset, lockout or server-side PIN model. It also hides money behind Show amounts and masks bank/ID, but the underlying APIs currently expose unmasked data.
Decide:
- Which actions require step-up? Likely candidates: money movement, payroll finalisation, invoice/payment changes, exit/delete, post-lock corrections, bank/profile changes, sensitive downloads.
- Device biometric, app PIN, or biometric with PIN fallback? If PIN, 4 digits or 6?
- How are PIN/biometric enrolled, reset and locked? Self-service, admin reset, OTP/re-authentication?
- Default for Show amounts: hidden until tapped (as prototype) or visible? Does it reset on sign-out/navigation?
- Which roles can see unmasked bank/ID/amounts? Is mobile available to all roles including Viewer?
- What happens on a shared phone after sign-out or session timeout?
Starting proposal: Biometric preferred with server-verified PIN fallback; PIN hashed with attempt lockout and admin/re-auth reset. Gate money movement, finalisation, destructive actions, post-lock corrections and bank/ID changes. Amounts hidden by default via Show amounts, reset on sign-out; all roles only see what server authorises.
OD-13 — Chat scope and offline behaviour
Context: The prototypes are fixed task flows with deterministic chips/JSON; there is no LLM or AI assistant. No offline write exists today. HLD assumes the mobile app is a capability-driven task router, with offline attendance queueing only.
Decide:
- Is free text only a shortcut into a fixed task list, or do you want an AI assistant that can interpret requests?
- Who can mark attendance offline — supervisors/admins only, or employees too?
- Offline write scope: attendance marking only, or also corrections/timesheets?
- What may be cached offline — site roster, draft attendance, own profile? Should payslips, invoices, bank/ID data be blocked offline?
- What happens to queued offline attendance if a roster/placement changes before sync?
Starting proposal: Fixed capability-driven task router in v1, no LLM. Offline writes only for authorised attendance capture, with cached roster and idempotent batch sync; all payroll, billing, approvals and document reads require network. On conflict, reject changed rows and show current server values.
B. Policy decisions for workflow features
OD-06 — Timesheet versus attendance
Context: “Send my timesheet” is a new flow; there is no timesheet table. Attendance is currently the time record used for pay/billing.
Decide:
- Is timesheet evidence only, a request to correct attendance, or the source of truth that replaces attendance?
- Who submits it and who approves — supervisor, Admin, or auto-accepted?
- Daily, weekly or monthly? Does it include project splits and hours?
- Can it change pay/billing, or only trigger an attendance-change request?
- Can an employee submit for days already marked by a supervisor?
Starting proposal: Attendance remains the pay/bill source; timesheet is evidence and can request an attendance change, which requires supervisor/Admin approval.
OD-07 — Leave policy
Context: “Apply for leave” is new; there are no leave types, balances or accrual records. Attendance enum has a generic LEAVE status.
Decide:
- Leave types (paid/unpaid, sick, casual, earned, etc.).
- Annual entitlement, accrual, carry-forward, negative balance?
- Who approves — supervisor, Admin, or both by type?
- Does approval automatically write attendance as LEAVE? Can it overwrite an existing attendance day?
- Is any leave paid? Does paid leave count for client billing?
- Half-day leave, overlap with holiday/weekly off, cancellation and balance adjustment rules?
Starting proposal: Configurable leave types with balances; supervisor approves own team, Admin can override; approved leave writes attendance through a recorded change; only explicitly paid leave types affect payroll; unpaid leave is not billed unless contracted otherwise.
OD-08 — Expenses: reimbursement versus recovery
Context: The schema/job role has both expenses and expensesRecoverable; FnF currently deducts recoverable expenses (sample ₹20/day), while “Claim an expense” is a new employee flow. The direction and settlement path are unclear.
Decide:
- Which expenses are company reimbursements to the employee, and which are recoveries from the employee?
- Should these remain two separate concepts in the UI/data model?
- Who approves, can approval be partial, are receipts required, are there limits/categories?
- Are reimbursements paid through payroll, a separate bank payout, or adjusted against recovery?
- How does this replace/relate to the existing per-day recoverable expense in FnF?
- Any GST/tax treatment?
Starting proposal: Separate “expense claim” (employee spent, company reimburses, approved, paid via payroll or bank) from “recoverable/shared expense” (company recovers from salary/FnF). Never combine both directions in one net value without separate lines.
OD-09 — Advances and recovery
Context: Current Advance requires a clientId and projectId; the prototype shows a new ₹5,000 advance as ₹5,000 outstanding while the employee already has ₹5,000 outstanding. There is no repayment ledger/schedule.
Decide:
- Must an advance always belong to a client/project, and why? Or is that optional allocation?
- Is recovery automatic from the next pay run, manual against a pay run, or scheduled installments?
- Maximum deduction per pay run? Can net pay go below zero?
- How are multiple advances and partial repayments tracked?
- What happens to outstanding advances on exit/FnF?
- Interest-free? Waiver/write-off allowed and by whom?
Starting proposal: Client/project allocation optional unless needed for billing; maintain a single outstanding ledger across advances; automatic recovery from next pay run with a configurable cap; FnF settles remaining balance; no interest.
OD-12 — Settings, language and notifications
Context: Settings/activity/notification flows exist in the prototype with no current records. The app is likely used on shared phones as well as personal devices.
Decide:
- Which languages are required for v1?
- Which notification events and channels: push, in-app, email, SMS? Which events — approval requests/results, payslip ready, payment, attendance reminders, invoice overdue?
- Who can edit organisation details/logo/address/tax details?
- Should notifications avoid amounts/PII by default?
- On sign-out, should local chat history, cache, offline roster and drafts be wiped?
- Any retention/audit requirement?
Starting proposal: English + Hindi in v1; push + in-app first, email optional; Admin-only organisation edits; no sensitive amounts/PII in notification text; sign-out wipes chat, cache, offline roster, drafts and tokens.
C. Delivery and rollout questions
G1 — Deployment topology
Context: Today the app uses SQLite and local disk with no worker, CI or deployment config. The target needs private files, PDF generation, push and an outbox worker, which do not work reliably with a SQLite file or in-process jobs.
Decide: Long-running Node container/service, or serverless? Which cloud/provider and region (India data residency)? Managed PostgreSQL, S3-compatible storage, queue/worker, FCM project — do you already have these accounts/providers?
Starting proposal: Long-running Node service + managed PostgreSQL 16 with backups/PITR + private S3-compatible storage + separate outbox worker, hosted in an India region; FCM for push.
Q1 — Existing data and migration
Context: The repo tracks local SQLite database files, but I don’t know whether a real deployment exists or whether production data is involved.
Decide:
- Is the current app deployed with real data? (If yes, restrict access now.)
- Do we migrate all history, or open at a cut-over month with opening balances?
- Must old payslips/invoices remain viewable/editable after migration?
- Are historical attendance days clear enough to map to placements?
Q2 — Users, identity and devices
Context: Current login is email + password. Field staff may not have company email or personal smartphones.
Decide: Rough number of employees, supervisors, admins, viewers and sites/projects? Do all field staff have email/phone? Personal Android phones or shared site devices? Minimum Android version and typical network availability? What should the primary login identifier be — email, phone + OTP, or employee code + password?
Q3 — V1 mobile scope and distribution
Context: The prototype includes billing/invoices/client payments, payroll, requests and files. The backend phases can deliver these incrementally.
Decide:
- Which roles and features are in the first Android pilot? Is billing/invoice creation in Android v1 or later/web-only?
- Is Viewer role required on mobile?
- How will the app be distributed — Play Store internal/closed testing, MDM, or sideload APK?
- Who is the first pilot group/site?
Suggested answer format
OD-01:
OD-02:
OD-03:
OD-10:
OD-04:
OD-05:
OD-11:
OD-13:
OD-06:
OD-07:
OD-08:
OD-09:
OD-12:
G1:
Q1:
Q2:
Q3:
Historical note: this step is complete — all IDs were answered/finalized and recorded in the HLD, analysis, deep analysis and LLD linked above.
