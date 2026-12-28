# Handoff package

1. Copy this folder to the repository root as handoff/.
2. Give the AI developer: "Read handoff/AGENT_RULES.md, then do the next task in handoff/BACKLOG.md."
3. After each task, a person or a second AI reviews the diff and that the tests really assert behaviour.

| File | Use |
| --- | --- |
| AGENT_RULES.md, BACKLOG.md, DECISIONS.md | How to work, what to do, what is settled |
| db/schema.sql, db/constraint_tests.sql | Database and attack tests (never yet run) |
| openapi.yaml | API contract (not run through an OpenAPI validator) |
| fixtures/canonical.json | Exact expected money values |
| tools/verify.py | Fails missing routes, tests, placeholders, skipped tests |
| *.md (HLD, LLDs) | Design. Its web paths are proposals until T01 maps the code |

## reference/
Background only, lowest authority. Where it differs from DECISIONS.md, the schema, the API contract or the LLDs, they win.
- "analysis section N" in BACKLOG.md = reference/Payroll_Chat_UI_UX_analysis_and_Android_build_requirements.md
- "testing study" = reference/Payroll_deep_analysis_tested_findings_and_data_design.md
- "UI prototypes" = reference/payroll-chat-ui-ux.zip (layout only; its numbers and rules are outdated)
