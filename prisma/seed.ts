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
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
