import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const organization = await prisma.organization.upsert({
    where: { name: "Acme Corporation" },
    update: {},
    create: { name: "Acme Corporation" },
  });

  const users = [
    {
      name: "Super Admin",
      email: "superadmin@admin.com",
      password: "SuperAdmin@123",
      role: "SUPER_ADMIN" as const,
      organizationId: organization.id,
    },
    {
      name: "Admin User",
      email: "admin@admin.com",
      password: "Admin@123",
      role: "ADMIN" as const,
      organizationId: organization.id,
    },
    {
      name: "Employee User",
      email: "employee@employee.com",
      password: "Employee@123",
      role: "EMPLOYEE" as const,
      organizationId: organization.id,
    },
  ];

  for (const user of users) {
    const hashedPassword = await bcrypt.hash(user.password, 12);

    await prisma.user.upsert({
      where: { email: user.email },
      update: {
        name: user.name,
        password: hashedPassword,
        role: user.role,
        organizationId: user.organizationId,
      },
      create: {
        name: user.name,
        email: user.email,
        password: hashedPassword,
        role: user.role,
        organizationId: user.organizationId,
      },
    });
  }

  console.log("Seeded demo users:");
  users.forEach((user) => {
    console.log(`- ${user.role}: ${user.email} / ${user.password}`);
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
