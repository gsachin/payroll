import bcrypt from "bcryptjs";
import { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  CreateUserInput,
  UpdateUserInput,
  UserListItem,
} from "@/features/users/schemas";

const userSelect = {
  id: true,
  name: true,
  email: true,
  mobileNumber: true,
  employeeCode: true,
  aadhaarNumber: true,
  address: true,
  dateOfBirth: true,
  gender: true,
  fatherOrHusbandName: true,
  maritalStatus: true,
  bloodGroup: true,
  nationality: true,
  designation: true,
  roleCategory: true,
  skillTrade: true,
  employmentType: true,
  dailyWage: true,
  overtimeRate: true,
  salaryType: true,
  pfNumber: true,
  esiNumber: true,
  uanNumber: true,
  workLocation: true,
  supervisor: true,
  status: true,
  currentAddress: true,
  permanentAddress: true,
  addressLine1: true,
  addressLine2: true,
  city: true,
  state: true,
  pincode: true,
  document1: true,
  document2: true,
  bankName: true,
  branchName: true,
  bankAccountNumber: true,
  ifscCode: true,
  emergencyContactNumber: true,
  emergencyContactName: true,
  emergencyContactRelation: true,
  employmentStatus: true,
  joiningDate: true,
  labourRate: true,
  labourRateType: true,
  panNumber: true,
  profilePhotoUrl: true,
  organization: { select: { id: true, name: true } },
  role: true,
  createdAt: true,
  updatedAt: true,
} as const;

function normalizeOptionalString(value?: string | null) {
  if (value === undefined) {
    return undefined;
  }
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseOptionalDate(value?: string | null) {
  if (value === undefined) return undefined;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid date format: ${value}`);
  }
  return parsed;
}

function parseOptionalFloat(value?: string | null) {
  if (value === undefined) return undefined;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (Number.isNaN(parsed)) {
    throw new Error(`Invalid numeric format: ${value}`);
  }
  return parsed;
}

function parseEmploymentStatus(value?: string | null) {
  const normalized = normalizeOptionalString(value)?.toUpperCase()?.replace(/\s+/g, "_");
  if (normalized === undefined) return undefined;
  if (normalized === null) return null;
  if (normalized === "ACTIVE" || normalized === "INACTIVE") {
    return normalized as typeof import("@prisma/client").EmploymentStatus;
  }
  throw new Error(`Invalid employment status: ${value}`);
}

function parseLabourRateType(value?: string | null) {
  const normalized = normalizeOptionalString(value)?.toUpperCase()?.replace(/\s+/g, "_");
  if (normalized === undefined) return undefined;
  if (normalized === null) return null;
  if (normalized === "DAILY_WAGE" || normalized === "PER_DAY_RATE") {
    return normalized as typeof import("@prisma/client").LabourRateType;
  }
  throw new Error(`Invalid labour rate type: ${value}`);
}

function toUserListItem(user: {
  id: string;
  name: string;
  email: string;
  mobileNumber?: string | null;
  employeeCode?: string | null;
  aadhaarNumber?: string | null;
  address?: string | null;
  dateOfBirth?: Date | null;
  gender?: string | null;
  fatherOrHusbandName?: string | null;
  maritalStatus?: string | null;
  bloodGroup?: string | null;
  nationality?: string | null;
  designation?: string | null;
  roleCategory?: string | null;
  skillTrade?: string | null;
  employmentType?: string | null;
  dailyWage?: number | null;
  overtimeRate?: number | null;
  salaryType?: string | null;
  pfNumber?: string | null;
  esiNumber?: string | null;
  uanNumber?: string | null;
  workLocation?: string | null;
  supervisor?: string | null;
  status?: string | null;
  currentAddress?: string | null;
  permanentAddress?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  document1?: string | null;
  document2?: string | null;
  bankName?: string | null;
  branchName?: string | null;
  bankAccountNumber?: string | null;
  ifscCode?: string | null;
  emergencyContactNumber?: string | null;
  emergencyContactName?: string | null;
  emergencyContactRelation?: string | null;
  employmentStatus?: import("@prisma/client").EmploymentStatus | null;
  joiningDate?: Date | null;
  labourRate?: number | null;
  labourRateType?: import("@prisma/client").LabourRateType | null;
  panNumber?: string | null;
  profilePhotoUrl?: string | null;
  organization?: { id: string; name: string } | null;
  role: Role;
  createdAt: Date;
  updatedAt: Date;
}): UserListItem {
  return {
    ...user,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
    mobileNumber: user.mobileNumber ?? null,
    employeeCode: user.employeeCode ?? null,
    aadhaarNumber: user.aadhaarNumber ?? null,
    address: user.address ?? null,
    dateOfBirth: user.dateOfBirth?.toISOString() ?? null,
    gender: user.gender ?? null,
    fatherOrHusbandName: user.fatherOrHusbandName ?? null,
    maritalStatus: user.maritalStatus ?? null,
    bloodGroup: user.bloodGroup ?? null,
    nationality: user.nationality ?? null,
    designation: user.designation ?? null,
    roleCategory: user.roleCategory ?? null,
    skillTrade: user.skillTrade ?? null,
    employmentType: user.employmentType ?? null,
    dailyWage: user.dailyWage?.toString() ?? null,
    overtimeRate: user.overtimeRate?.toString() ?? null,
    salaryType: user.salaryType ?? null,
    pfNumber: user.pfNumber ?? null,
    esiNumber: user.esiNumber ?? null,
    uanNumber: user.uanNumber ?? null,
    workLocation: user.workLocation ?? null,
    supervisor: user.supervisor ?? null,
    status: user.status ?? null,
    currentAddress: user.currentAddress ?? null,
    permanentAddress: user.permanentAddress ?? null,
    addressLine1: user.addressLine1 ?? null,
    addressLine2: user.addressLine2 ?? null,
    city: user.city ?? null,
    state: user.state ?? null,
    pincode: user.pincode ?? null,
    document1: user.document1 ?? null,
    document2: user.document2 ?? null,
    bankName: user.bankName ?? null,
    branchName: user.branchName ?? null,
    bankAccountNumber: user.bankAccountNumber ?? null,
    ifscCode: user.ifscCode ?? null,
    emergencyContactNumber: user.emergencyContactNumber ?? null,
    emergencyContactName: user.emergencyContactName ?? null,
    emergencyContactRelation: user.emergencyContactRelation ?? null,
    employmentStatus: user.employmentStatus ?? null,
    joiningDate: user.joiningDate?.toISOString() ?? null,
    labourRate: user.labourRate?.toString() ?? null,
    labourRateType: user.labourRateType ?? null,
    panNumber: user.panNumber ?? null,
    profilePhotoUrl: user.profilePhotoUrl ?? null,
    organizationName: user.organization?.name ?? null,
  };
}

export async function listUsers(): Promise<UserListItem[]> {
  const users = await prisma.user.findMany({
    select: userSelect,
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
  });

  return users.map(toUserListItem);
}

export async function listUsersPage({
  cursor,
  limit = 100,
}: {
  cursor?: string | null;
  limit?: number;
}): Promise<{ data: UserListItem[]; nextCursor: string | null; hasMore: boolean }> {
  const take = Math.min(Math.max(limit, 25), 250);

  const users = await prisma.user.findMany({
    select: userSelect,
    orderBy: [{ role: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    take: take + 1,
    ...(cursor
      ? { skip: 1, cursor: { id: cursor } }
      : {}),
  });

  const hasMore = users.length > take;
  const data = users.slice(0, take).map(toUserListItem);
  const nextCursor = hasMore ? data[data.length - 1]?.id ?? null : null;

  return { data, nextCursor, hasMore };
}

export async function getUserById(id: string) {
  return prisma.user.findUnique({
    where: { id },
    select: userSelect,
  });
}

export async function getUserByEmployeeCode(employeeCode: string) {
  return prisma.user.findUnique({
    where: { employeeCode },
    select: userSelect,
  });
}

export async function createUser(input: CreateUserInput) {
  const existingEmail = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });

  if (existingEmail) {
    throw new Error("A user with this email already exists.");
  }

  if (input.mobileNumber) {
    const existingMobile = await prisma.user.findFirst({
      where: { mobileNumber: input.mobileNumber },
      select: { id: true },
    });

    if (existingMobile) {
      throw new Error("A user with this mobile number already exists.");
    }
  }

  if (input.employeeCode) {
    const existingCode = await prisma.user.findUnique({
      where: { employeeCode: input.employeeCode },
      select: { id: true },
    });

    if (existingCode) {
      throw new Error("A user with this employee code already exists.");
    }
  }

  const hashedPassword = await bcrypt.hash(input.password, 12);

  const data: {
    name: string;
    email: string;
    password: string;
    role: Role;
    mobileNumber?: string | null;
    employeeCode?: string | null;
    aadhaarNumber?: string | null;
    address?: string | null;
    dateOfBirth?: Date | null;
    gender?: string | null;
    fatherOrHusbandName?: string | null;
    maritalStatus?: string | null;
    bloodGroup?: string | null;
    nationality?: string | null;
    designation?: string | null;
    roleCategory?: string | null;
    skillTrade?: string | null;
    employmentType?: string | null;
    dailyWage?: number | null;
    overtimeRate?: number | null;
    salaryType?: string | null;
    pfNumber?: string | null;
    esiNumber?: string | null;
    uanNumber?: string | null;
    workLocation?: string | null;
    supervisor?: string | null;
    status?: string | null;
    currentAddress?: string | null;
    permanentAddress?: string | null;
    addressLine1?: string | null;
    addressLine2?: string | null;
    city?: string | null;
    state?: string | null;
    pincode?: string | null;
    document1?: string | null;
    document2?: string | null;
    bankName?: string | null;
    branchName?: string | null;
    bankAccountNumber?: string | null;
    ifscCode?: string | null;
    emergencyContactNumber?: string | null;
    emergencyContactName?: string | null;
    emergencyContactRelation?: string | null;
    employmentStatus?: typeof import("@prisma/client").EmploymentStatus | null;
    joiningDate?: Date | null;
    labourRate?: number | null;
    labourRateType?: typeof import("@prisma/client").LabourRateType | null;
    panNumber?: string | null;
    profilePhotoUrl?: string | null;
  } = {
    name: input.name,
    email: input.email,
    password: hashedPassword,
    role: input.role,
  };

  if (input.mobileNumber !== undefined) {
    data.mobileNumber = normalizeOptionalString(input.mobileNumber);
  }

  if (input.employeeCode !== undefined) {
    data.employeeCode = normalizeOptionalString(input.employeeCode);
  }

  data.aadhaarNumber = normalizeOptionalString(input.aadhaarNumber);
  data.address = normalizeOptionalString(input.address);
  data.dateOfBirth = parseOptionalDate(input.dateOfBirth);
  data.gender = normalizeOptionalString(input.gender);
  data.fatherOrHusbandName = normalizeOptionalString(input.fatherOrHusbandName);
  data.maritalStatus = normalizeOptionalString(input.maritalStatus);
  data.bloodGroup = normalizeOptionalString(input.bloodGroup);
  data.nationality = normalizeOptionalString(input.nationality);
  data.designation = normalizeOptionalString(input.designation);
  data.roleCategory = normalizeOptionalString(input.roleCategory);
  data.skillTrade = normalizeOptionalString(input.skillTrade);
  data.employmentType = normalizeOptionalString(input.employmentType);
  data.dailyWage = parseOptionalFloat(input.dailyWage);
  data.overtimeRate = parseOptionalFloat(input.overtimeRate);
  data.salaryType = normalizeOptionalString(input.salaryType);
  data.pfNumber = normalizeOptionalString(input.pfNumber);
  data.esiNumber = normalizeOptionalString(input.esiNumber);
  data.uanNumber = normalizeOptionalString(input.uanNumber);
  data.workLocation = normalizeOptionalString(input.workLocation);
  data.supervisor = normalizeOptionalString(input.supervisor);
  data.status = normalizeOptionalString(input.status) ?? "AVAILABLE";
  data.currentAddress = normalizeOptionalString(input.currentAddress);
  data.permanentAddress = normalizeOptionalString(input.permanentAddress);
  data.addressLine1 = normalizeOptionalString(input.addressLine1);
  data.addressLine2 = normalizeOptionalString(input.addressLine2);
  data.city = normalizeOptionalString(input.city);
  data.state = normalizeOptionalString(input.state);
  data.pincode = normalizeOptionalString(input.pincode);
  data.document1 = normalizeOptionalString(input.document1);
  data.document2 = normalizeOptionalString(input.document2);
  data.bankName = normalizeOptionalString(input.bankName);
  data.branchName = normalizeOptionalString(input.branchName);
  data.bankAccountNumber = normalizeOptionalString(input.bankAccountNumber);
  data.ifscCode = normalizeOptionalString(input.ifscCode);
  data.emergencyContactNumber = normalizeOptionalString(input.emergencyContactNumber);
  data.emergencyContactName = normalizeOptionalString(input.emergencyContactName);
  data.emergencyContactRelation = normalizeOptionalString(input.emergencyContactRelation);
  data.employmentStatus = parseEmploymentStatus(input.employmentStatus);
  data.joiningDate = parseOptionalDate(input.joiningDate);
  data.labourRate = parseOptionalFloat(input.labourRate);
  data.labourRateType = parseLabourRateType(input.labourRateType);
  data.panNumber = normalizeOptionalString(input.panNumber);
  data.profilePhotoUrl = normalizeOptionalString(input.profilePhotoUrl);

  const user = await prisma.user.create({
    data,
    select: userSelect,
  });

  return toUserListItem(user);
}

export async function updateUser(input: UpdateUserInput) {
  const existing = await prisma.user.findUnique({
    where: { id: input.id },
    select: { id: true, email: true, mobileNumber: true, employeeCode: true, role: true },
  });

  if (!existing) {
    throw new Error("User not found.");
  }

  const emailTaken = await prisma.user.findFirst({
    where: {
      email: input.email,
      NOT: { id: input.id },
    },
    select: { id: true },
  });

  if (emailTaken) {
    throw new Error("A user with this email already exists.");
  }

  if (input.mobileNumber && input.mobileNumber !== existing.mobileNumber) {
    const mobileTaken = await prisma.user.findFirst({
      where: { mobileNumber: input.mobileNumber },
      select: { id: true },
    });
    if (mobileTaken) {
      throw new Error("A user with this mobile number already exists.");
    }
  }

  if (input.employeeCode && input.employeeCode !== existing.employeeCode) {
    const codeTaken = await prisma.user.findFirst({
      where: { employeeCode: input.employeeCode },
      select: { id: true },
    });
    if (codeTaken) {
      throw new Error("A user with this employee code already exists.");
    }
  }

  const data: {
    name: string;
    email: string;
    role: Role;
    password?: string;
    mobileNumber?: string | null;
    employeeCode?: string | null;
    aadhaarNumber?: string | null;
    address?: string | null;
    dateOfBirth?: Date | null;
    gender?: string | null;
    fatherOrHusbandName?: string | null;
    maritalStatus?: string | null;
    bloodGroup?: string | null;
    nationality?: string | null;
    designation?: string | null;
    roleCategory?: string | null;
    skillTrade?: string | null;
    employmentType?: string | null;
    dailyWage?: number | null;
    overtimeRate?: number | null;
    salaryType?: string | null;
    pfNumber?: string | null;
    esiNumber?: string | null;
    uanNumber?: string | null;
    workLocation?: string | null;
    supervisor?: string | null;
    status?: string | null;
    currentAddress?: string | null;
    permanentAddress?: string | null;
    addressLine1?: string | null;
    addressLine2?: string | null;
    city?: string | null;
    state?: string | null;
    pincode?: string | null;
    document1?: string | null;
    document2?: string | null;
    bankName?: string | null;
    branchName?: string | null;
    bankAccountNumber?: string | null;
    ifscCode?: string | null;
    emergencyContactNumber?: string | null;
    emergencyContactName?: string | null;
    emergencyContactRelation?: string | null;
    employmentStatus?: typeof import("@prisma/client").EmploymentStatus | null;
    joiningDate?: Date | null;
    labourRate?: number | null;
    labourRateType?: typeof import("@prisma/client").LabourRateType | null;
    panNumber?: string | null;
    profilePhotoUrl?: string | null;
  } = {
    name: input.name,
    email: input.email,
    role: input.role,
  };

  if (input.mobileNumber !== undefined) {
    data.mobileNumber = normalizeOptionalString(input.mobileNumber);
  }

  if (input.employeeCode !== undefined) {
    data.employeeCode = normalizeOptionalString(input.employeeCode);
  }

  data.aadhaarNumber = normalizeOptionalString(input.aadhaarNumber);
  data.address = normalizeOptionalString(input.address);
  data.dateOfBirth = parseOptionalDate(input.dateOfBirth);
  data.gender = normalizeOptionalString(input.gender);
  data.fatherOrHusbandName = normalizeOptionalString(input.fatherOrHusbandName);
  data.maritalStatus = normalizeOptionalString(input.maritalStatus);
  data.bloodGroup = normalizeOptionalString(input.bloodGroup);
  data.nationality = normalizeOptionalString(input.nationality);
  data.designation = normalizeOptionalString(input.designation);
  data.roleCategory = normalizeOptionalString(input.roleCategory);
  data.skillTrade = normalizeOptionalString(input.skillTrade);
  data.employmentType = normalizeOptionalString(input.employmentType);
  data.dailyWage = parseOptionalFloat(input.dailyWage);
  data.overtimeRate = parseOptionalFloat(input.overtimeRate);
  data.salaryType = normalizeOptionalString(input.salaryType);
  data.pfNumber = normalizeOptionalString(input.pfNumber);
  data.esiNumber = normalizeOptionalString(input.esiNumber);
  data.uanNumber = normalizeOptionalString(input.uanNumber);
  data.workLocation = normalizeOptionalString(input.workLocation);
  data.supervisor = normalizeOptionalString(input.supervisor);
  data.status = normalizeOptionalString(input.status);
  data.currentAddress = normalizeOptionalString(input.currentAddress);
  data.permanentAddress = normalizeOptionalString(input.permanentAddress);
  data.addressLine1 = normalizeOptionalString(input.addressLine1);
  data.addressLine2 = normalizeOptionalString(input.addressLine2);
  data.city = normalizeOptionalString(input.city);
  data.state = normalizeOptionalString(input.state);
  data.pincode = normalizeOptionalString(input.pincode);
  data.document1 = normalizeOptionalString(input.document1);
  data.document2 = normalizeOptionalString(input.document2);
  data.bankName = normalizeOptionalString(input.bankName);
  data.branchName = normalizeOptionalString(input.branchName);
  data.bankAccountNumber = normalizeOptionalString(input.bankAccountNumber);
  data.ifscCode = normalizeOptionalString(input.ifscCode);
  data.emergencyContactNumber = normalizeOptionalString(input.emergencyContactNumber);
  data.emergencyContactName = normalizeOptionalString(input.emergencyContactName);
  data.emergencyContactRelation = normalizeOptionalString(input.emergencyContactRelation);
  data.employmentStatus = parseEmploymentStatus(input.employmentStatus);
  data.joiningDate = parseOptionalDate(input.joiningDate);
  data.labourRate = parseOptionalFloat(input.labourRate);
  data.labourRateType = parseLabourRateType(input.labourRateType);
  data.panNumber = normalizeOptionalString(input.panNumber);
  data.profilePhotoUrl = normalizeOptionalString(input.profilePhotoUrl);

  if (input.password && input.password.length > 0) {
    data.password = await bcrypt.hash(input.password, 12);
  }

  const user = await prisma.user.update({
    where: { id: input.id },
    data,
    select: userSelect,
  });

  return toUserListItem(user);
}

export async function deleteUser(id: string, actorId: string) {
  if (id === actorId) {
    throw new Error("You cannot delete your own account.");
  }

  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, role: true },
  });

  if (!user) {
    throw new Error("User not found.");
  }

  if (user.role === Role.SUPER_ADMIN) {
    const superAdminCount = await prisma.user.count({
      where: { role: Role.SUPER_ADMIN },
    });

    if (superAdminCount <= 1) {
      throw new Error("Cannot delete the last super admin account.");
    }
  }

  await prisma.$transaction([
    prisma.attendance.deleteMany({
      where: {
        OR: [{ employeeId: id }, { markedById: id }],
      },
    }),
    prisma.employeeAuditLog.deleteMany({
      where: {
        OR: [{ employeeId: id }, { actorId: id }],
      },
    }),
    prisma.projectAssignmentEmployee.deleteMany({ where: { employeeId: id } }),
    prisma.projectAssignment.updateMany({
      where: { supervisorId: id },
      data: { supervisorId: null },
    }),
    prisma.user.delete({ where: { id } }),
  ]);
}

export async function getUserStats() {
  const [total, superAdmin, admin, employee, viewOnlyAdmin] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { role: Role.SUPER_ADMIN } }),
    prisma.user.count({ where: { role: Role.ADMIN } }),
    prisma.user.count({ where: { role: Role.EMPLOYEE } }),
    prisma.user.count({ where: { role: Role.VIEW_ONLY_ADMIN } }),
  ]);

  return { total, superAdmin, admin, employee, viewOnlyAdmin };
}
