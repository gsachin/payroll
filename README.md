# Admin Portal

Next.js application with role-based authentication for **Super Admin** and **Admin** users.

## Tech stack

- Next.js 16 (App Router)
- NextAuth.js v5 (credentials provider)
- Prisma + SQLite
- Tailwind CSS

## Getting started

```bash
npm install
npm run db:setup
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Demo accounts

| Role        | Email                  | Password         |
|-------------|------------------------|------------------|
| Super Admin | superadmin@admin.com   | SuperAdmin@123   |
| Admin       | admin@admin.com        | Admin@123          |

## Routes

- `/login` — Sign in page
- `/dashboard/super-admin` — Super admin dashboard (user management)
- `/dashboard/admin` — Admin dashboard (operational tasks)

Middleware protects dashboard routes and redirects users to the correct dashboard based on role.

## Environment variables

Copy `.env.example` to `.env` and set:

- `DATABASE_URL` — SQLite database path
- `AUTH_SECRET` — Secret for NextAuth JWT signing

Generate a production secret with:

```bash
openssl rand -base64 32
```
