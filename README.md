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

Open [http://localhost:3000](http://localhost:3000).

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

The scripts use a project-local PostgreSQL 16 cluster under `.local/postgres` on `postgresql://<local-user>@localhost:55432/erp` when `.env` has no usable PostgreSQL 16 `TARGET_DATABASE_URL`. They generate dev-only `AUTH_SECRET` and `PII_ENCRYPTION_KEY` values if `.env` is missing or still has placeholders, run Prisma migrations and seed, execute type-check/lint/tests/audit/build, install Android SDK packages if needed, and run `./gradlew testDebugUnitTest :app:assembleDebug`. Existing `.env` files are not overwritten. Options include `--skip-db`, `--skip-android`, `--skip-android-build`, `--upgrade` and `--with-emulator` (use the matching PowerShell switches on Windows).

## Scripts

- `npm run dev` — start the development server
- `npm run build` — create a production build
- `npm run start` — start the production server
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
- `TARGET_DATABASE_URL` — PostgreSQL 16 connection string for the target schema, migrations, seed and tests (for example `postgresql://localhost:5432/erp`)
- `AUTH_SECRET` — Secret for NextAuth JWT signing
- `SEED_ADMIN_EMAIL` — Optional email for the initial super admin created by `npm run db:seed`
- `SEED_ADMIN_PASSWORD` — Optional password for the initial super admin

Generate a production secret with:

```bash
openssl rand -base64 32
```

## CI

`.github/workflows/ci.yml` runs install, type-check, lint, test, build and dependency audit on every push and pull request, with a PostgreSQL 16 service for the database tests.
