const { PrismaClient } = require('@prisma/client');

async function main() {
  const prisma = new PrismaClient();
  try {
    const email = 'fromform8@yahoo.com';
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      console.log('User already exists:', existing.id, existing.email);
      return;
    }

    const user = await prisma.user.create({
      data: {
        name: 'AddEmpForm8',
        employeeCode: 'AUTO-2026-001',
        email,
        password: '',
        role: 'EMPLOYEE',
        mobileNumber: '9090101010',
        aadhaarNumber: '567856785678',
        panNumber: 'HGJFD3218Y',
        dateOfBirth: new Date('2026-08-01'),
        gender: 'MALE',
        fatherOrHusbandName: '',
        maritalStatus: 'SINGLE',
        bloodGroup: 'A+',
        nationality: 'INDIAN',
        joiningDate: new Date('2026-08-11'),
        status: 'ACTIVE',
      },
    });

    console.log('Created user:', user.id, user.email);
  } catch (err) {
    console.error('Error:', err);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main();
