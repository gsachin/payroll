import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const clients = await prisma.client.findMany({ select: { id: true, name: true }, take: 20 });
  const projects = await prisma.project.findMany({ select: { id: true, clientId: true, name: true, code: true }, take: 20 });
  console.log('CLIENTS', JSON.stringify(clients, null, 2));
  console.log('PROJECTS', JSON.stringify(projects, null, 2));

  const sample = {
    clientId: clients[0]?.id ?? '',
    name: 'Debug Project 123',
    code: '',
    description: '',
    type: '',
    category: '',
    status: 'PLANNING',
    ownerId: null,
    siteInchargeId: null,
    accountManagerId: null,
    budget: null,
    startDate: '2026-08-18',
    endDate: '2026-09-18',
    durationDays: null,
    country: 'India',
    state: 'Maharashtra',
    city: 'Mumbai',
    pinCode: '400001',
    address: 'Main Street',
    siteArea: '',
  };

  try {
    const client = await prisma.client.findUnique({ where: { id: sample.clientId } });
    const base = (client?.name?.slice(0, 3) || 'PRJ').toUpperCase();
    const count = await prisma.project.count({ where: { clientId: sample.clientId } });
    sample.code = `${base}-${String(count + 1).padStart(3, '0')}`;
    const created = await prisma.project.create({ data: { ...sample, clientId: sample.clientId, code: sample.code, startDate: new Date(sample.startDate), endDate: new Date(sample.endDate) } });
    console.log('CREATED', created);
  } catch (error) {
    console.error('CREATE_ERROR', error);
  }
}

main().finally(() => prisma.$disconnect());
