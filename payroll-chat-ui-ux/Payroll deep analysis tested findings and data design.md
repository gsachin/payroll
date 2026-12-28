# Payroll deep analysis: tested findings and data design

Dec 26, 2026 · Updated Dec 27, 2026 · @Sachin

## Result: what testing changed

The current data model cannot carry the product: in normal use it can bill the wrong client, pay a person twice and delete attendance history. The study inferred these from the code, and they now reproduce when run. Some fixes should not wait for the rebuild.

- **Most urgent:** deleting a user can erase other people’s attendance, and saving a day sheet can change stored rates.
- **Check now if invoices have gone out:** the invoice screen leaves out half days and allowances.
- **Design answer:** tie every attendance day to a dated placement, keep its rates, and record pay and billing against the day.

**How this was tested.** A throwaway copy of the app, with made-up November 2026 data and a substitute SQLite driver because the normal database engine could not be downloaded. Attendance, payroll and invoice code was called directly; exit and payment ran through the local app with a signed-in user. No screens were clicked. The repository was not changed.

This builds on the earlier feasibility and compatibility study, now checked against the repository with dependencies, build, audit and Android/API compatibility in [Dependencies, feasibility and compatibility](Payroll%20Chat%20UI%20UX%20analysis%20and%20Android%20build%20requirements.md#11-dependencies-feasibility-and-compatibility). Product and delivery decisions confirmed on Dec 27, 2026 are in section 9 of that analysis and section 2.4 of the [HLD](HLD%20-%20Payroll%20Android%20Extension.md); table, API and app-level detail is in the draft [LLD](LLD%20-%20Payroll%20Android%20Extension.md).

## Findings reproduced by running the code

Findings 1–7 from the study happen as described. Finding 8 is a missing field, so there was nothing to run.

| Study finding | What the run showed | Effect |
| --- | --- | --- |
| 1. No site on attendance | A worker with 3 days at client 1 was given a client 2 assignment. Client 2’s invoice figure then showed the same 3 days (₹4,248, identical to client 1’s). | Wrong client billed |
| 2. No end or transfer | The second assignment was accepted. Payroll showed two rows of ₹2,400 gross for the same 3 days. | Double pay |
| 3. Exit and deletion | Recording an exit cut the client’s full days from 4 to 2, although the attendance records remained. Deleting a worker erased their records. | Under-billing, lost history |
| 4. Admin staff | An admin could be assigned but not marked (“Selected user is not an employee”). Payroll showed ₹0. | Staff unpaid |
| 5. Bulk marking | 2 entries sent, 1 saved, no error. | Silent gaps |
| 6. Future and paid days | A date in March 2027 saved. A paid day changed to half day, or to absent, kept its paid flag. | Records contradict payments |
| 7. Rate overrides | With overrides of ₹5,000 bill and ₹3,000 cost, the day stored ₹1,200 and ₹800. Invoice and payroll used those. | Agreed rates ignored |
| 8. Overtime | Read, not run: a rate is stored per person, but no hours are recorded anywhere. | Overtime cannot be paid from this data |

## Further findings

Testing turned up problems that change money or erase records during ordinary use. The first three matter most.

| Problem | Evidence | How it was checked |
| --- | --- | --- |
| Deleting a user also deletes every attendance record that user **marked**, including other people’s. | Deleting the admin who had marked two workers took that day’s records from 2 to 0. | Ran the delete function |
| Saving a day sheet re-prices everyone already marked on it, not just the person changed. | After a rate change, an unchanged worker’s stored bill rate went from ₹1,200 to ₹1,500. | Ran the save function with the entries the screen’s code would send; screen not clicked |
| The invoice screen bills full days only. Half days and allowances are left out. | For 2 full days and 1 half day, the server’s total was ₹3,375; the screen’s formula gives ₹2,400 before GST. | Ran the server total; applied the screen’s formula to its output |
| Assignment start and end dates are ignored. | A November day was billed on an assignment starting 1 December. | Ran the invoice total |
| The same client, project and month can be invoiced twice. | Both requests were accepted. | Ran the invoice route |
| Work from home, leave and holiday are unpaid and counted under absent. | A worker with one of each showed 3 in the absent column. | Ran the payroll route |
| Half days can never be marked as paid. | “Mark as paid” flagged the full day and left the half day blank. | Ran the payment route |

Whether half days, allowances, leave and holidays should be billed or paid is a business rule that the code cannot settle. The screen and server disagreed; the rule is now confirmed (Dec 27, 2026): Present/WFH = 1, Half-day = 0.5, Absent/unpaid = 0, paid leave/holiday only by explicit policy, allowances prorated, overtime off; billing uses the same day fractions, allowances only where contracted, GST 18% (analysis section 9 / HLD Section 2.4).

## Proposed attendance and assignment data design

Each attendance day should record where it was worked, at what rate, and whether it has been billed and paid. Today the app works these out again from the person’s current assignment, which causes most of the failures above.

| Record | Holds | Replaces |
| --- | --- | --- |
| Placement | Person, assignment (project, client, role), start date, end date, end reason, any agreed rate. Ended, never deleted. | The link row that exit and deletion remove |
| Attendance day | Person, **placement**, work date (a date, not a timestamp), shift number, status, hours if overtime is in scope, rates fixed at first marking, who marked it | One row per person per day with no site |
| Attendance change | Old value, new value, reason, who, when. Added to, never edited. | Silent overwrite |
| Pay run and pay line | The days paid, amount, date paid | The paid flag on the day |
| Invoice and invoice line | The days billed, rate, amount, tax | Totals sent in by the browser |

**Rules the database itself should enforce.** These were tried on a small model of the design, not on the app.

| Rule | How | Result when tried |
| --- | --- | --- |
| A person’s placements never overlap | PostgreSQL exclusion constraint on person and date range | Overlap rejected (PostgreSQL 16) |
| One record per person, date and shift | Unique index | Duplicate rejected (SQLite) |
| A day is billed on one live invoice line only | Unique index that skips voided lines | Second line rejected (SQLite) |
| One live invoice per project and month | Unique index that skips void invoices | Second invoice rejected (SQLite) |
| Records with history cannot be deleted | Restricting foreign keys; people are deactivated | Delete rejected (SQLite) |

**Rules for the server.**

- Store money as whole paise and calculate every amount on the server.
- Keep the stored rates when a day is corrected. Re-price only when someone deliberately moves the day to another placement.
- Save only the rows the user changed, and report every row that was refused.
- Judge “today” and future dates in Indian time.
- Before pay-run lock, correct attendance with append-only history. After lock—or once a day is on a pay line or invoice line—Admin corrects via an adjustment with step-up (OD-04); unpaid differences go to the next pay run and billed differences via credit note/next invoice.
- Apply one server-owned policy (confirmed Dec 27): Present/WFH = 1, Half-day = 0.5, Absent/unpaid = 0, paid leave/holiday only by explicit policy, allowances prorated, overtime off; billing uses the same fractions, allowances only where contracted, GST 18%. Return the applied policy with summaries.
- `SUPERVISOR` is a first-class role with full salary/invoice visibility; Supervisor client-payment recording and other sensitive actions are audit-logged; leave, expense claims and recoverable expenses stay separate ledgers/lines; advance client/project allocation is optional and recovery is ledger-based with a configurable cap (finalized default 25% of gross per pay run, R-06).

Finalized R-01 sets one placement at a time, one project per site and one attendance shift per person/date (`shiftNo=1`) in v1; the schema keeps `shiftNo` so future multi-shift operation does not require a redesign.

## Migration, order of work and finalized defaults

**No legacy data migration (Q1, Dec 27, 2026).** No old/production data exists, so the new model starts fresh on PostgreSQL 16 (G1) with seed/fixture data. No cut-over mapping, opening pay run or old/new reconciliation is needed; do not migrate tracked local SQLite files.

If real legacy data is ever discovered, use this contingency: old records cannot all be given a site with certainty, so plan a cut-over date rather than full conversion. Exit and deletion may have removed assignment links, stored rates may have been rewritten, and saved invoices hold totals without the days behind them. Link a day automatically only where exactly one assignment fits it; put the rest on a review list; keep months before cut-over read-only; carry paid flags into an opening pay run.

**Order of work**

1. Confirm no hidden deployment holds real data; if found, back it up and close the open API (the study’s first blocker).
2. Fix the current repository baseline (four compile files, dependency security), then stop-loss fixes if the current app stays in use: deactivate users instead of deleting them, keep assignment links on exit, save only changed rows without re-pricing, and reject duplicate invoices.
3. Apply the confirmed pay/billing rules and finalized R-01..R-10 defaults (HLD Section 2.4) to the server/invoice calculation at their phase gates.
4. Build the new schema/services using the confirmed decisions; start fresh on PostgreSQL 16 with no legacy migration.
5. Validate one canonical fixture month across payslip, mark-paid, summary, invoice and FnF, then pilot one month on the new system before launch.

Steps 1–3 do not depend on the new design. The study’s advice to hold discovery before new app code still stands. The Dec 26 dependency check adds two immediate gates: the current repository does not pass its own typecheck or `next build` (four existing files), and the proposed PostgreSQL exclusion constraint cannot be enforced on the current SQLite provider. Fix the build and security baseline, then move to PostgreSQL before applying the new schema; details are in section 11 of the companion analysis above.

**Finalized defaults (Dec 27, 2026)**

Confirmed decisions are in analysis section 9 and HLD Section 2.4; the R-01..R-10 defaults are also finalized there. No open product or configuration decision remains:

| Question / item | Finalized default and what it changes |
| --- | --- |
| Can a person work two sites or shifts in one day? | One placement at a time and one attendance shift per person/date (`shiftNo=1`) in v1; schema keeps `shiftNo` for future multi-shift support (R-01) |
| Does a night shift belong to the day it starts? | Yes — work date is the IST calendar date on which the shift starts; shift end does not change the work date |
| Does the client sign off attendance before invoicing? | No client sign-off gate in v1; invoices are generated from server attendance and policy, and later disputes use credit note/next-invoice adjustment (OD-04, R-02) |
| Leave entitlements/accrual/paid types; expense categories/limits/receipts/payout; advance recovery cap/waiver; PIN length/lockout; payment due dates/overpayment handling | Finalized R-02..R-07: Net 30 default terms; reject overpayment; system-numbered credit notes; 4-digit PIN with 5-attempt/15-minute lockout; leave types default unpaid/zero balance/no accrual; receipt required and payroll payout default; 25% default advance recovery cap and no waiver except Admin adjustment |
| Q2 user/site counts and device survey; Q3 distribution channel and first pilot site; G1 provider accounts/FCM project | Finalized R-08..R-10: G1 India-region topology fixed with pre-staging provisioning; minSdk 26 planning floor with survey as validation input; Play internal/closed testing for pilot; first live client/project chosen by Admin at pilot start |
