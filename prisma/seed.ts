import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma-target/client";

const connectionString = process.env.TARGET_DATABASE_URL;
if (!connectionString) {
  throw new Error("TARGET_DATABASE_URL is required to seed the database");
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

const FIXTURE_ORGANIZATION_ID = "00000000-0000-0000-0000-000000000001";

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || "Payroll@123";

const DEMO_USERS: ReadonlyArray<{
  readonly role: "SUPER_ADMIN" | "ADMIN" | "SUPERVISOR" | "EMPLOYEE" | "VIEWER";
  readonly fullName: string;
  readonly email: string;
  readonly mobile: string;
}> = [
  {
    role: "SUPER_ADMIN",
    fullName: "Demo Super Admin",
    email: "superadmin@payroll.local",
    mobile: "9000000001",
  },
  {
    role: "ADMIN",
    fullName: "Demo Admin",
    email: "admin@payroll.local",
    mobile: "9000000002",
  },
  {
    role: "SUPERVISOR",
    fullName: "Demo Supervisor",
    email: "supervisor@payroll.local",
    mobile: "9000000003",
  },
  {
    role: "EMPLOYEE",
    fullName: "Demo Employee",
    email: "employee@payroll.local",
    mobile: "9000000004",
  },
  {
    role: "VIEWER",
    fullName: "Demo Viewer",
    email: "viewer@payroll.local",
    mobile: "9000000005",
  },
];

async function seedDemoUsers(organizationId: string) {
  if (process.env.SEED_DEMO_USERS !== "true" && process.env.SEED_DEMO_USERS !== "1") {
    return;
  }
  if (process.env.NODE_ENV === "production") {
    console.warn("SEED_DEMO_USERS is ignored when NODE_ENV=production.");
    return;
  }

  const hashedPassword = await bcrypt.hash(DEMO_PASSWORD, 10);
  for (const demo of DEMO_USERS) {
    const existing = await prisma.user_account.findFirst({
      where: { org_id: organizationId, email: demo.email },
    });
    let userId: string;
    if (existing) {
      await prisma.user_account.update({
        where: { id: existing.id },
        data: {
          full_name: demo.fullName,
          mobile: demo.mobile,
          password_hash: hashedPassword,
          role: demo.role,
          status: "ACTIVE",
          exited_on: null,
        },
      });
      userId = existing.id;
    } else {
      const created = await prisma.user_account.create({
        data: {
          org_id: organizationId,
          full_name: demo.fullName,
          email: demo.email,
          mobile: demo.mobile,
          password_hash: hashedPassword,
          role: demo.role,
          status: "ACTIVE",
          joined_on: new Date("2026-01-01T00:00:00.000Z"),
        },
      });
      userId = created.id;
    }
    await prisma.$executeRaw`
      INSERT INTO user_scope (user_id, scope_type, scope_id)
      VALUES (${userId}::uuid, 'ORG', NULL)
      ON CONFLICT (user_id, scope_type, scope_id) DO NOTHING
    `;
  }

  console.log("\nSeeded dev demo users (login with email or mobile + password):");
  console.log("  Role         | Email                          | Mobile     | Password");
  console.log("  -------------|--------------------------------|------------|------------------");
  for (const demo of DEMO_USERS) {
    console.log(
      `  ${demo.role.padEnd(12)} | ${demo.email.padEnd(30)} | ${demo.mobile.padEnd(10)} | ${DEMO_PASSWORD}`,
    );
  }
  console.log("");
}

async function main() {
  const organization = await prisma.organization.upsert({
    where: { id: FIXTURE_ORGANIZATION_ID },
    update: {},
    create: {
      id: FIXTURE_ORGANIZATION_ID,
      name: "Fixture Organization",
    },
  });

  const adminEmail = process.env.SEED_ADMIN_EMAIL;
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;

  if (adminEmail && adminPassword) {
    const hashedPassword = await bcrypt.hash(adminPassword, 12);
    const existing = await prisma.user_account.findFirst({
      where: { org_id: organization.id, email: adminEmail },
    });
    if (existing) {
      await prisma.user_account.update({
        where: { id: existing.id },
        data: {
          full_name: process.env.SEED_ADMIN_NAME ?? "Super Admin",
          password_hash: hashedPassword,
          role: "SUPER_ADMIN",
          status: "ACTIVE",
        },
      });
    } else {
      await prisma.user_account.create({
        data: {
          org_id: organization.id,
          full_name: process.env.SEED_ADMIN_NAME ?? "Super Admin",
          email: adminEmail,
          password_hash: hashedPassword,
          role: "SUPER_ADMIN",
        },
      });
    }
    console.log(`Seeded super admin user: ${adminEmail}`);
  } else {
    console.log(
      "Seeded fixture organization. Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD to create an initial admin user.",
    );
  }

  await seedDemoUsers(organization.id);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
