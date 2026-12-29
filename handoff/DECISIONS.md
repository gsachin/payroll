# Decisions

TPO DEFAULT: build to this unless the product owner changes it here. BLOCKED: needs the named person; build nothing that guesses the answer.

| Ref | Decision | Status |
| --- | --- | --- |
| N-00 | The app is not live (owner, Dec 27, 2026). The urgent-patch task T02 is removed. No data migration | DECIDED |
| N-01 | Night allowance applies only to days flagged night shift | TPO DEFAULT |
| N-02 | Weekly off per placement; holiday calendar; WEEKLY_OFF status | TPO DEFAULT |
| N-03 | Unmarked expected days block pay lock until Admin acknowledges | TPO DEFAULT |
| N-04 | Internal staff use an INTERNAL project, never invoiced | TPO DEFAULT |
| N-05 | Overtime: store minutes, pay nothing. Go-live of payroll is blocked until confirmed lawful | BLOCKED: payroll/labour adviser |
| N-06 | PF, ESI, professional tax, TDS, minimum wage | BLOCKED: payroll/labour adviser |
| N-07 | GST fields, SAC code, numbering, rounding | BLOCKED: accountant (go-live of invoicing) |
| N-08 | No biometric step-up on shared phones | TPO DEFAULT |
| N-09 | Sign-out blocked while attendance is unsent, or explicit discard (changes OD-12) | TPO DEFAULT |
| N-10 | Supervisor marks and corrects only placements they supervise (narrows the v2 matrix) | TPO DEFAULT |
| N-11 | Data retention and DPDP duties | BLOCKED: privacy adviser |

Blocked items do not stop building the engine. They stop real payroll or real invoices (task R01).
Fixture values in fixtures/canonical.json are PROPOSED until the payroll owner signs them.
