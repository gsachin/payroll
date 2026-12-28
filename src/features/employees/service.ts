import bcrypt from "bcryptjs";
import type { Prisma } from "@/generated/prisma/client";
import { Role } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import {
  CreateEmployeeInput,
  EmployeeAuditLogItem,
  EmployeeListItem,
  UpdateEmployeeInput,
} from "./schemas";

/**
 * Generate a unique employee code in format AUTO-YYYY-NNN
 * where YYYY is the current year and NNN is a sequential number
 */
async function generateEmployeeCode(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `AUTO-${year}-`;

  // Find the highest sequence number for this year
  const lastEmployee = await prisma.user.findFirst({
    where: {
      employeeCode: {
        startsWith: prefix,
      },
    },
    select: { employeeCode: true },
    orderBy: { createdAt: "desc" },
  });

  let nextNumber = 1;
  if (lastEmployee?.employeeCode) {
    // Extract the numeric part from the employee code
    const parts = lastEmployee.employeeCode.split("-");
    const lastNum = parseInt(parts[parts.length - 1], 10);
    if (!isNaN(lastNum)) {
      nextNumber = lastNum + 1;
    }
  }

  return `${prefix}${String(nextNumber).padStart(3, "0")}`;
}

const employeeSelect = {
  id: true,
  name: true,
  employeeCode: true,
  email: true,
  role: true,
  mobileNumber: true,
  aadhaarNumber: true,
  panNumber: true,
  address: true,
  profilePhotoUrl: true,
  joiningDate: true,
  employmentStatus: true,
  labourRate: true,
  labourRateType: true,
  organizationId: true,
  organization: { select: { id: true, name: true } },
  createdAt: true,
  updatedAt: true,
} as const;

type EmployeeRecord = {
  id: string;
  name: string;
  employeeCode?: string | null;
  email: string;
  role: Role;
  mobileNumber?: string | null;
  aadhaarNumber?: string | null;
  panNumber?: string | null;
  address?: string | null;
  profilePhotoUrl?: string | null;
  joiningDate?: Date | null;
  employmentStatus?: "ACTIVE" | "INACTIVE" | null;
  labourRate?: number | null;
  labourRateType?: "DAILY_WAGE" | "PER_DAY_RATE" | null;
  organizationId?: string | null;
  organization?: { name: string } | null;
  createdAt: Date;
  updatedAt: Date;
};

function toEmployeeListItem(employee: EmployeeRecord): EmployeeListItem {
  return {
    id: employee.id,
    name: employee.name,
    employeeCode: employee.employeeCode ?? null,
    email: employee.email,
    role: employee.role as "EMPLOYEE" | "ADMIN",
    mobileNumber: employee.mobileNumber ?? null,
    aadhaarNumber: employee.aadhaarNumber ?? null,
    panNumber: employee.panNumber ?? null,
    address: employee.address ?? null,
    profilePhotoUrl: employee.profilePhotoUrl ?? null,
    joiningDate: employee.joiningDate?.toISOString() ?? null,
    employmentStatus: employee.employmentStatus ?? null,
    labourRate: employee.labourRate ?? null,
    labourRateType: employee.labourRateType ?? null,
    organizationId: employee.organizationId ?? null,
    organizationName: employee.organization?.name ?? null,
    createdAt: employee.createdAt.toISOString(),
    updatedAt: employee.updatedAt.toISOString(),
  };
}

export async function listEmployees(
  actor: { role: Role; organizationId?: string | null },
  options?: {
    search?: string;
    organizationId?: string | null;
    employmentStatus?: "ACTIVE" | "INACTIVE";
    activeOnly?: boolean;
    page?: number;
    perPage?: number;
  },
) {
  const where: Prisma.UserWhereInput = { role: { in: ["EMPLOYEE", "ADMIN"] } };

  if (actor.role === "ADMIN") {
    where.organizationId = actor.organizationId;
  }

  if (options?.organizationId) {
    where.organizationId = options.organizationId;
  }

  if (options?.employmentStatus) {
    where.employmentStatus = options.employmentStatus;
  }

  if (options?.activeOnly) {
    where.employmentStatus = "ACTIVE";
  }

  if (options?.search) {
    const search = options.search.trim();
    where.OR = [
      { name: { contains: search } },
      { email: { contains: search } },
      { mobileNumber: { contains: search } },
    ];
  }

  const page = options?.page ?? 1;
  const perPage = options?.perPage ?? 10;

  const [total, employees] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      select: employeeSelect,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * perPage,
      take: perPage,
    }),
  ]);

  return { employees: employees.map(toEmployeeListItem), total };
}

export async function listEmployeesPage({
  cursor,
  limit = 100,
}: {
  cursor?: string | null;
  limit?: number;
}): Promise<{ data: EmployeeListItem[]; nextCursor: string | null; hasMore: boolean }> {
  const take = Math.min(Math.max(limit, 25), 250);

  const employees = await prisma.user.findMany({
    where: { role: { in: ["EMPLOYEE", "ADMIN"] } },
    select: employeeSelect,
    orderBy: [{ role: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    take: take + 1,
    ...(cursor
      ? { skip: 1, cursor: { id: cursor } }
      : {}),
  });

  const hasMore = employees.length > take;
  const data = employees.slice(0, take).map(toEmployeeListItem);
  const nextCursor = hasMore ? data[data.length - 1]?.id ?? null : null;

  return { data, nextCursor, hasMore };
}

export async function getEmployeeById(id: string) {
  const employee = await prisma.user.findUnique({
    where: { id },
    select: employeeSelect,
  });

  if (!employee || (employee.role !== "EMPLOYEE" && employee.role !== "ADMIN")) {
    return null;
  }

  return toEmployeeListItem(employee);
}

async function recordEmployeeAudit(
  action: "CREATED" | "UPDATED" | "ASSIGNED" | "TRANSFERRED" | "DELETED",
  employeeId: string,
  actorId: string,
  organizationId?: string | null,
  details?: string,
) {
  await prisma.employeeAuditLog.create({
    data: {
      action,
      employeeId,
      actorId,
      organizationId,
      details,
    },
  });
}

export async function createEmployee(input: CreateEmployeeInput, actorId: string) {
  const existing = await prisma.user.findFirst({
    where: {
      OR: [
        { email: input.email },
        { mobileNumber: input.mobileNumber },
        { aadhaarNumber: input.aadhaarNumber },
        { panNumber: input.panNumber },
      ],
    },
    select: { id: true, email: true, mobileNumber: true, aadhaarNumber: true, panNumber: true },
  });

  if (existing) {
    if (existing.email === input.email) {
      throw new Error("A user with this email already exists.");
    }
    if (existing.mobileNumber === input.mobileNumber) {
      throw new Error("A user with this mobile number already exists.");
    }
    if (existing.aadhaarNumber === input.aadhaarNumber) {
      throw new Error("A user with this Aadhaar number already exists.");
    }
    if (existing.panNumber === input.panNumber) {
      throw new Error("A user with this PAN number already exists.");
    }
  }

  // Auto-generate employee code if not provided
  const employeeCode = input.employeeCode || await generateEmployeeCode();

  const hashedPassword = input.password
    ? await bcrypt.hash(input.password, 12)
    : "";

  const employee = await prisma.user.create({
    data: {
      name: input.name,
      employeeCode: employeeCode,
      email: input.email,
      password: hashedPassword,
      role: input.role === "ADMIN" ? "ADMIN" : "EMPLOYEE",
      mobileNumber: input.mobileNumber,
      aadhaarNumber: input.aadhaarNumber,
      panNumber: input.panNumber,
      address: input.address,
      profilePhotoUrl: input.profilePhotoUrl,
      dateOfBirth: input.dateOfBirth,
      gender: input.gender,
      fatherOrHusbandName: input.fatherOrHusbandName,
      maritalStatus: input.maritalStatus,
      bloodGroup: input.bloodGroup,
      nationality: input.nationality,
      joiningDate: input.joiningDate,
      employmentStatus: input.employmentStatus,
      labourRate: input.labourRate,
      labourRateType: input.labourRateType,
      designation: input.designation,
      roleCategory: input.roleCategory,
      skillTrade: input.skillTrade,
      employmentType: input.employmentType,
      dailyWage: input.dailyWage,
      overtimeRate: input.overtimeRate,
      salaryType: input.salaryType,
      pfNumber: input.pfNumber,
      esiNumber: input.esiNumber,
      uanNumber: input.uanNumber,
      workLocation: input.workLocation,
      supervisor: input.supervisor,
      status: input.status || "AVAILABLE",
      addressLine1: input.addressLine1,
      addressLine2: input.addressLine2,
      city: input.city,
      state: input.state,
      pincode: input.pincode,
      organizationId: input.organizationId,
    },
    select: employeeSelect,
  });

  await recordEmployeeAudit(
    "CREATED",
    employee.id,
    actorId,
    employee.organizationId,
    `Created employee ${employee.name}`,
  );

  return toEmployeeListItem(employee);
}

export async function updateEmployee(input: UpdateEmployeeInput, actorId: string) {
  const existing = await prisma.user.findUnique({
    where: { id: input.id },
    select: {
      id: true,
      role: true,
      organizationId: true,
      name: true,
    },
  });

  if (
    !existing ||
    (existing.role !== "EMPLOYEE" && existing.role !== "ADMIN")
  ) {
    throw new Error("Employee not found.");
  }

  const emailTaken = await prisma.user.findFirst({
    where: { email: input.email, NOT: { id: input.id } },
    select: { id: true },
  });

  if (emailTaken) {
    throw new Error("A user with this email already exists.");
  }

  const data: Prisma.UserUncheckedUpdateInput = {
    name: input.name,
    employeeCode: input.employeeCode,
    email: input.email,
    mobileNumber: input.mobileNumber,
    aadhaarNumber: input.aadhaarNumber,
    panNumber: input.panNumber,
    address: input.address,
    profilePhotoUrl: input.profilePhotoUrl,
    dateOfBirth: input.dateOfBirth,
    gender: input.gender,
    fatherOrHusbandName: input.fatherOrHusbandName,
    maritalStatus: input.maritalStatus,
    bloodGroup: input.bloodGroup,
    nationality: input.nationality,
    joiningDate: input.joiningDate,
    employmentStatus: input.employmentStatus,
    labourRate: input.labourRate,
    labourRateType: input.labourRateType,
    designation: input.designation,
    roleCategory: input.roleCategory,
    skillTrade: input.skillTrade,
    employmentType: input.employmentType,
    dailyWage: input.dailyWage,
    overtimeRate: input.overtimeRate,
    salaryType: input.salaryType,
    pfNumber: input.pfNumber,
    esiNumber: input.esiNumber,
    uanNumber: input.uanNumber,
    workLocation: input.workLocation,
    supervisor: input.supervisor,
    status: input.status,
    addressLine1: input.addressLine1,
    addressLine2: input.addressLine2,
    city: input.city,
    state: input.state,
    pincode: input.pincode,
    organizationId: input.organizationId,
  };

  if (typeof input.password === "string" && input.password.length > 0) {
    data.password = await bcrypt.hash(input.password, 12);
  }

  const employee = await prisma.user.update({
    where: { id: input.id },
    data,
    select: employeeSelect,
  });

  const changeType =
    existing.organizationId !== input.organizationId
      ? existing.organizationId
        ? "TRANSFERRED"
        : "ASSIGNED"
      : "UPDATED";

  await recordEmployeeAudit(
    changeType,
    employee.id,
    actorId,
    employee.organizationId,
    `Updated employee ${employee.name}`,
  );

  return toEmployeeListItem(employee);
}

export async function deleteEmployee(id: string, actorId: string) {
  const employee = await prisma.user.findUnique({
    where: { id },
    select: { id: true, role: true, name: true, organizationId: true },
  });

  if (
    !employee ||
    (employee.role !== "EMPLOYEE" && employee.role !== "ADMIN")
  ) {
    throw new Error("Employee not found.");
  }

  await recordEmployeeAudit(
    "DELETED",
    employee.id,
    actorId,
    employee.organizationId,
    `Deleted employee ${employee.name}`,
  );

  await prisma.$transaction(async (transaction) => {
    await transaction.attendance.deleteMany({ where: { employeeId: id } });
    await transaction.attendance.deleteMany({ where: { markedById: id } });
    await transaction.employeeAuditLog.deleteMany({ where: { employeeId: id } });
    await transaction.employeeAuditLog.deleteMany({ where: { actorId: id } });
    await transaction.projectAssignmentEmployee.deleteMany({ where: { employeeId: id } });
    await transaction.projectAssignment.updateMany({
      where: { supervisorId: id },
      data: { supervisorId: null },
    });
    await transaction.user.delete({ where: { id } });
  });
}

export async function listEmployeeAuditLogs() {
  const logs = await prisma.employeeAuditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 20,
    include: {
      employee: true,
      actor: true,
      organization: true,
    },
  });

  return logs.map((log) => ({
    id: log.id,
    action: log.action,
    employeeName: log.employee.name,
    actorName: log.actor.name,
    organizationName: log.organization?.name ?? null,
    details: log.details,
    createdAt: log.createdAt.toISOString(),
  }));
}

export async function listOrganizations() {
  return prisma.organization.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
}
