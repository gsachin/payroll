import { redirect } from "next/navigation";
import {  AttendanceStatus, Role  } from "@/generated/prisma/enums";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import UserManagementPanelClient from "@/components/users/UserManagementPanelClient";

export default async function SuperAdminEmployeesPage() {
  const session = await auth();

  if (!session?.user || session.user.role !== "SUPER_ADMIN") {
    redirect("/login");
  }

  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const tomorrowStart = new Date(todayStart);
  tomorrowStart.setUTCDate(tomorrowStart.getUTCDate() + 1);

  const [employees, organizations, auditLog, todaysAttendance] = await Promise.all([
    prisma.user.findMany({
      where: { role: { in: [Role.EMPLOYEE, Role.ADMIN] } },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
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
        organizationId: true,
        organization: { select: { name: true } },
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.organization.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.employeeAuditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        employee: { select: { name: true } },
        actor: { select: { name: true } },
        organization: { select: { name: true } },
      },
    }),
    prisma.attendance.findMany({
      where: {
        date: { gte: todayStart, lt: tomorrowStart },
        status: { in: [AttendanceStatus.PRESENT, AttendanceStatus.LEAVE] },
        employee: { role: Role.EMPLOYEE },
      },
      select: { status: true },
    }),
  ]);

  return (
    <div className="space-y-8">

      <UserManagementPanelClient
        todayAttendanceCounts={{
          present: todaysAttendance.filter(
            (attendance) => attendance.status === AttendanceStatus.PRESENT,
          ).length,
          onLeave: todaysAttendance.filter(
            (attendance) => attendance.status === AttendanceStatus.LEAVE,
          ).length,
        }}
        initialUsers={employees.map((employee) => ({
          id: employee.id,
          name: employee.name,
          email: employee.email,
          mobileNumber: employee.mobileNumber ?? null,
          employeeCode: employee.employeeCode ?? null,
          aadhaarNumber: employee.aadhaarNumber ?? null,
          address: employee.address ?? null,
          dateOfBirth: employee.dateOfBirth ? employee.dateOfBirth.toISOString() : null,
          gender: employee.gender ?? null,
          fatherOrHusbandName: employee.fatherOrHusbandName ?? null,
          maritalStatus: employee.maritalStatus ?? null,
          bloodGroup: employee.bloodGroup ?? null,
          nationality: employee.nationality ?? null,
          designation: employee.designation ?? null,
          roleCategory: employee.roleCategory ?? null,
          skillTrade: employee.skillTrade ?? null,
          employmentType: employee.employmentType ?? null,
          dailyWage: employee.dailyWage ? employee.dailyWage.toString() : null,
          overtimeRate: employee.overtimeRate ? employee.overtimeRate.toString() : null,
          salaryType: employee.salaryType ?? null,
          pfNumber: employee.pfNumber ?? null,
          esiNumber: employee.esiNumber ?? null,
          uanNumber: employee.uanNumber ?? null,
          workLocation: employee.workLocation ?? null,
          supervisor: employee.supervisor ?? null,
          status: employee.status ?? null,
          currentAddress: employee.currentAddress ?? null,
          permanentAddress: employee.permanentAddress ?? null,
          addressLine1: employee.addressLine1 ?? null,
          addressLine2: employee.addressLine2 ?? null,
          city: employee.city ?? null,
          state: employee.state ?? null,
          pincode: employee.pincode ?? null,
          document1: employee.document1 ?? null,
          document2: employee.document2 ?? null,
          bankName: employee.bankName ?? null,
          branchName: employee.branchName ?? null,
          bankAccountNumber: employee.bankAccountNumber ?? null,
          ifscCode: employee.ifscCode ?? null,
          emergencyContactNumber: employee.emergencyContactNumber ?? null,
          emergencyContactName: employee.emergencyContactName ?? null,
          emergencyContactRelation: employee.emergencyContactRelation ?? null,
          employmentStatus: employee.employmentStatus ?? null,
          joiningDate: employee.joiningDate ? employee.joiningDate.toISOString() : null,
          labourRate: employee.labourRate ? employee.labourRate.toString() : null,
          labourRateType: employee.labourRateType ?? null,
          panNumber: employee.panNumber ?? null,
          profilePhotoUrl: employee.profilePhotoUrl ?? null,
          organizationName: employee.organization?.name ?? null,
          role: employee.role,
          createdAt: employee.createdAt ? employee.createdAt.toISOString() : "",
          updatedAt: employee.updatedAt ? employee.updatedAt.toISOString() : "",
        }))}
        currentUserId={session.user.id}
      />
    </div>
  );
}
