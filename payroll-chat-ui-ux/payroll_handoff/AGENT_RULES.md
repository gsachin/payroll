# Rules for the AI developer

The repository already has AGENTS.md and CLAUDE.md. Do not overwrite them; add one line to AGENTS.md: "Follow handoff/AGENT_RULES.md".

## Loop for every task
1. Take the first task in BACKLOG.md whose verify.py fails and whose dependencies pass.
2. Read the listed documents and open the actual files before writing. Quote file:line in your plan.
3. Write the required tests first. Run them and confirm they fail.
4. Implement every step and operation.
5. Run type-check, lint, all tests, build and verify.py.
6. Write evidence/<ID>.md: files changed, commands run, real output, "exit code: N", and anything not done.
7. Stop for review. One task per session.

## Never
- Never invent a file, function, package, version, table, column or endpoint. Search first.
- Never leave placeholders, stubs, fake data in production code, or skipped tests.
- Never weaken or delete a test, constraint, fixture value or verify.py to make it pass.
- Never claim a command passed without pasting its output.
- Never calculate money outside rules.ts or in a client. Never use floating point for money.
- Never change a decision in DECISIONS.md.

## Stop and ask when
- Documents, schema, contract and code disagree. Order of authority: DECISIONS.md, schema.sql, openapi.yaml, integration LLD, LLD, HLD. Current code shows what exists, not what should exist.
- A step needs a secret, production access, data deletion or a BLOCKED decision.
- The same failure survives three attempts.

## Report format
Task, DONE or BLOCKED, what is incomplete, evidence file, one question if blocked.
"Mostly done" is not a status.
