import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { EmployeeProfile } from "@/components/employees/profile/EmployeeProfile";

export default async function EmployeeProfilePage({ params }: { params: Promise<{ id?: string }> }) {
  const session = await auth();

  if (!session?.user || session.user.role !== "SUPER_ADMIN") {
    redirect("/login");
  }

  const { id: employeeId = "" } = await params;
  const normalizedEmployeeId = String(employeeId ?? "").trim();
  if (!normalizedEmployeeId) {
    return (
      <div className="rounded-3xl border border-rose-200 bg-rose-50 p-8 text-sm text-rose-700">
        Invalid employee identifier.
      </div>
    );
  }

  const selectFields = {
    id: true,
    name: true,
    employeeCode: true,
    email: true,
    mobileNumber: true,
    aadhaarNumber: true,
    panNumber: true,
    address: true,
    profilePhotoUrl: true,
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
    organization: { select: { id: true, name: true } },
    role: true,
    createdAt: true,
    updatedAt: true,
  } as const;

  let employee = await prisma.user.findUnique({
    where: { id: employeeId },
    select: selectFields,
  });

  if (!employee) {
    employee = await prisma.user.findUnique({
      where: { employeeCode: employeeId },
      select: selectFields,
    });
  }

  if (!employee) {
    notFound();
  }

  const [exitRecord] = await prisma.$queryRaw<Array<{ lastWorkingDate: number | null }>>`
    SELECT "lastWorkingDate"
    FROM "User"
    WHERE "id" = ${employee.id}
  `;

  const lastWorkingDate = exitRecord?.lastWorkingDate
    ? new Date(exitRecord.lastWorkingDate)
    : null;
  const fnfAttendancePromise = lastWorkingDate
    ? prisma.attendance.findMany({
        where: {
          employeeId: employee.id,
          date: {
            ...(employee.joiningDate ? { gte: employee.joiningDate } : {}),
            lt: new Date(lastWorkingDate.getTime() + 24 * 60 * 60 * 1000),
          },
        },
        orderBy: { date: "asc" },
        select: {
          id: true,
          date: true,
          status: true,
          paymentStatus: true,
          costRate: true,
          nightShiftAllowance: true,
          otherAllowance: true,
          expensesRecoverable: true,
        },
      })
    : Promise.resolve([]);
  const fnfAdvancesPromise = lastWorkingDate
    ? prisma.advance.findMany({
        where: {
          employeeId: employee.id,
          date: {
            lt: new Date(lastWorkingDate.getTime() + 24 * 60 * 60 * 1000),
          },
        },
        orderBy: { date: "asc" },
        select: {
          id: true,
          date: true,
          amount: true,
          autoDeducted: true,
          reason: true,
          notes: true,
        },
      })
    : Promise.resolve([]);

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const [attendance, assignments, advances, activity, fnfAttendance, fnfAdvances] = await Promise.all([
    prisma.attendance.findMany({
      where: { employeeId: employee.id, date: { gte: monthStart, lt: nextMonthStart } },
      orderBy: { date: "desc" },
      select: {
        id: true,
        date: true,
        status: true,
        costRate: true,
        billRate: true,
        expenses: true,
        expensesRecoverable: true,
        advancesOutstanding: true,
        notes: true,
      },
    }),
    prisma.projectAssignmentEmployee.findMany({
      where: { employeeId: employee.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        assignment: {
          select: {
            status: true,
            startDate: true,
            endDate: true,
            billRateOverride: true,
            costRateOverride: true,
            client: { select: { name: true } },
            project: { select: { name: true } },
            jobRole: { select: { name: true, costRate: true } },
            supervisor: { select: { name: true } },
          },
        },
      },
    }),
    prisma.advance.findMany({
      where: { employeeId: employee.id },
      orderBy: { date: "desc" },
      take: 100,
      select: {
        id: true,
        date: true,
        amount: true,
        reason: true,
        notes: true,
        autoDeducted: true,
        client: { select: { name: true } },
        project: { select: { name: true } },
      },
    }),
    prisma.employeeAuditLog.findMany({
      where: { employeeId: employee.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        action: true,
        details: true,
        createdAt: true,
        actor: { select: { name: true } },
      },
    }),
    fnfAttendancePromise,
    fnfAdvancesPromise,
  ]);

  return (
    <EmployeeProfile
      employee={{
        ...employee,
        dateOfBirth: employee.dateOfBirth?.toISOString() ?? null,
        joiningDate: employee.joiningDate?.toISOString() ?? null,
        lastWorkingDate: exitRecord?.lastWorkingDate
          ? new Date(exitRecord.lastWorkingDate).toISOString()
          : null,
        organization: employee.organization,
        createdAt: employee.createdAt.toISOString(),
        updatedAt: employee.updatedAt.toISOString(),
      }}
      profileData={{
        attendance: attendance.map((record) => ({
          ...record,
          date: record.date.toISOString(),
        })),
        assignments: assignments.map(({ id, assignment }) => ({
          id,
          status: assignment.status,
          startDate: assignment.startDate?.toISOString() ?? null,
          endDate: assignment.endDate?.toISOString() ?? null,
          billRate: assignment.billRateOverride,
          costRate: assignment.costRateOverride,
          roleCostRate: assignment.jobRole?.costRate ?? null,
          clientName: assignment.client.name,
          projectName: assignment.project.name,
          jobRoleName: assignment.jobRole?.name ?? null,
          supervisorName: assignment.supervisor?.name ?? null,
        })),
        advances: advances.map((advance) => ({
          ...advance,
          date: advance.date.toISOString(),
          clientName: advance.client.name,
          projectName: advance.project.name,
        })),
        activity: activity.map((item) => ({
          ...item,
          createdAt: item.createdAt.toISOString(),
          actorName: item.actor.name,
        })),
        currentMonth: new Intl.DateTimeFormat("en-IN", {
          month: "long",
          year: "numeric",
        }).format(now),
      }}
      fnfData={
        lastWorkingDate
          ? {
              joiningDate: employee.joiningDate?.toISOString() ?? null,
              lastWorkingDate: lastWorkingDate.toISOString(),
              role: employee.designation ?? employee.skillTrade ?? employee.roleCategory,
              salaryType: employee.salaryType,
              dailyRate: employee.dailyWage ?? employee.labourRate ?? 0,
              attendance: fnfAttendance.map((record) => ({
                ...record,
                date: record.date.toISOString(),
              })),
              advances: fnfAdvances.map((advance) => ({
                ...advance,
                date: advance.date.toISOString(),
              })),
            }
          : null
      }
    />
  );
}
