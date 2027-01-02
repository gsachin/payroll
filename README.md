# Admin Portal

Next.js application with role-based authentication for **Super Admin**, **Admin**, **Employee** and **View Only Admin** users.

## Tech stack

- Next.js 16 (App Router)
- NextAuth.js v5 (credentials provider)
- Prisma 7
  - Target PostgreSQL 16 database (`prisma/schema.prisma`, client in `src/generated/prisma-target`)
  - Legacy SQLite client (`prisma/legacy.prisma`, `@prisma/adapter-better-sqlite3`, client in `src/generated/prisma`) used by the existing web app until it is replaced
- Tailwind CSS

## Getting started

```bash
npm ci
cp .env.example .env
npm run db:setup
npm run dev
```

Open [http://localhost:3100](http://localhost:3100) (`npm run dev` uses port 3100 to avoid the commonly occupied 3000).

There are no built-in demo accounts. `prisma/seed.ts` creates the default organization and creates an initial super admin only when `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` are provided in the environment.

### One-command dev setup

macOS/Linux/WSL:

```bash
./dev_setup_seed.sh --check   # report only, no changes
./dev_setup_seed.sh --yes     # install missing tools, migrate/seed, verify web and Android
```

Native Windows PowerShell 5.1+:

```powershell
powershell -ExecutionPolicy Bypass -File .\dev_setup_seed.ps1 -Check
powershell -ExecutionPolicy Bypass -File .\dev_setup_seed.ps1 -Yes
```

The scripts also start a Cloudflare quick tunnel (`cloudflared tunnel --url http://localhost:3100`) and print the public `https://*.trycloudflare.com` URL plus its `/login` and `/api/mobile/v1/` endpoints; the tunnel stays running in the background (PID/URL are stored under `.local/`). Use the Cloudflare URL in the Android app's editable server URL field to reach the API from a physical device. The scripts use Docker Desktop / Docker Engine to run PostgreSQL 16 in a container (`payroll-postgres`, image `postgres:16-alpine`, data volume `payroll_pgdata`) published on `postgresql://127.0.0.1:55440/erp` (non-default port to avoid conflicts with other apps; override with `ERP_PG_PORT`). The web dev server uses port `3100` (`ERP_WEB_PORT`) instead of 3000. The scripts generate dev-only `AUTH_SECRET` and `PII_ENCRYPTION_KEY` values if `.env` is missing or still has placeholders, run Prisma migrations and seed, create one dev account per role (`SUPER_ADMIN`, `ADMIN`, `SUPERVISOR`, `EMPLOYEE`, `VIEWER`) when `SEED_DEMO_USERS=true`, print the credentials and platform endpoints, execute type-check/lint/tests/audit/build, install Android SDK packages if needed, and run `./gradlew testDebugUnitTest :app:assembleDebug`. Existing `.env` files are not overwritten. Options include `--skip-db`, `--skip-android`, `--skip-android-build`, `--upgrade` and `--with-emulator` (use the matching PowerShell switches on Windows).

Seeded dev credentials (when `SEED_DEMO_USERS=true`; password defaults to `SEED_DEMO_PASSWORD` = `Payroll@123`):

| Role | Email | Mobile |
| --- | --- | --- |
| SUPER_ADMIN | superadmin@payroll.local | 9000000001 |
| ADMIN | admin@payroll.local | 9000000002 |
| SUPERVISOR | supervisor@payroll.local | 9000000003 |
| EMPLOYEE | employee@payroll.local | 9000000004 |
| VIEWER | viewer@payroll.local | 9000000005 |

## Scripts

- `npm run dev` — start the development server on port `3100` (override with `ERP_WEB_PORT` or `PORT`)
- `npm run build` — create a production build
- `npm run start` — start the production server on port `3100` (override with `ERP_WEB_PORT` or `PORT`)
- `npm run lint` — run ESLint
- `npm run type-check` — run TypeScript without emitting files
- `npm test` — run the test suite with Node's built-in test runner
- `npm run audit` — fail on high or critical dependency advisories
- `npm run db:generate` — generate the target PostgreSQL Prisma Client and the legacy SQLite client
- `npm run db:migrate` — run target PostgreSQL migrations in development
- `npm run db:seed` — seed the fixture organization and optional initial admin into PostgreSQL
- `npm run db:setup` — run target PostgreSQL migrations and then seed

## Routes

- `/login` — Sign in page
- `/dashboard/super-admin` — Super admin dashboard (user management)
- `/dashboard/admin` — Admin dashboard (operational tasks)

Middleware protects dashboard routes and redirects users to the correct dashboard based on role.

## Environment variables

Copy `.env.example` to `.env` and set:

- `DATABASE_URL` — Legacy SQLite database path used by the existing web app (for example `file:./prisma/dev.db`)
- `TARGET_DATABASE_URL` — PostgreSQL 16 connection string for the target schema, migrations, seed and tests (for example `postgresql://localhost:55440/erp`; the setup scripts use Docker Desktop on port 55440)
- `AUTH_SECRET` — Secret for NextAuth JWT signing
- `SEED_ADMIN_EMAIL` — Optional email for the initial super admin created by `npm run db:seed`
- `SEED_ADMIN_PASSWORD` — Optional password for the initial super admin

Generate a production secret with:

```bash
openssl rand -base64 32
```

## CI

`.github/workflows/ci.yml` runs install, type-check, lint, test, build and dependency audit on every push and pull request, with a PostgreSQL 16 service for the database tests.
