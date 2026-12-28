import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import AddEmployeeScreen from "@/components/employees/AddEmployeeScreen";

export default async function AddEmployeePage({
  searchParams,
}: {
  searchParams: Promise<{ editId?: string | string[] }>;
}) {
  const session = await auth();

  if (!session?.user || session.user.role !== "SUPER_ADMIN") {
    redirect("/login");
  }

  const { editId: rawEditId } = await searchParams;
  const editId = Array.isArray(rawEditId) ? rawEditId[0] : rawEditId;

  const [organizations, employee] = await Promise.all([
    prisma.organization.findMany({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    editId
      ? prisma.user.findUnique({
          where: { id: editId },
          select: {
            id: true,
            name: true,
            employeeCode: true,
            email: true,
            role: true,
            mobileNumber: true,
            aadhaarNumber: true,
            panNumber: true,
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
            joiningDate: true,
            labourRate: true,
            labourRateType: true,
            overtimeRate: true,
            salaryType: true,
            pfNumber: true,
            esiNumber: true,
            uanNumber: true,
            status: true,
            organizationId: true,
            workLocation: true,
            supervisor: true,
            createdAt: true,
            updatedAt: true,
          },
        })
      : null,
  ]);

  function normalizeEnumValue(value: string | null | undefined, allowedValues: string[]) {
    const normalized = String(value ?? "").trim().toUpperCase();
    return allowedValues.includes(normalized) ? normalized : "";
  }

  if (editId && !employee) {
    notFound();
  }

  const employeeEditData = employee
    ? {
        id: employee.id,
        fullName: employee.name,
        employeeCode: employee.employeeCode ?? "",
        dob: employee.dateOfBirth ? employee.dateOfBirth.toISOString().split("T")[0] : "",
        gender: normalizeEnumValue(employee.gender, ["MALE", "FEMALE", "OTHER"]),
        mobileNumber: employee.mobileNumber ?? "",
        email: employee.email,
        aadhaarNumber: employee.aadhaarNumber ?? "",
        panNumber: employee.panNumber ?? "",
        fatherName: employee.fatherOrHusbandName ?? "",
        maritalStatus: normalizeEnumValue(employee.maritalStatus, ["SINGLE", "MARRIED", "DIVORCED"]),
        bloodGroup: employee.bloodGroup ?? "",
        nationality: normalizeEnumValue(employee.nationality, ["INDIAN", "OTHER"]),
        joiningDate: employee.joiningDate ? employee.joiningDate.toISOString().split("T")[0] : "",
        designation: employee.designation ?? "",
        roleCategory: employee.roleCategory ?? "",
        skillTrade: employee.skillTrade ?? "",
        employmentType: employee.employmentType ?? "",
        dailyWage: employee.labourRate?.toString() ?? "",
        overtimeRate: employee.overtimeRate?.toString() ?? "",
        salaryType: employee.salaryType ?? "",
        pfNumber: employee.pfNumber ?? "",
        esiNumber: employee.esiNumber ?? "",
        uanNumber: employee.uanNumber ?? "",
        workLocation: employee.workLocation ?? "",
        supervisor: employee.supervisor ?? "",
        status: normalizeEnumValue(employee.status, ["ACTIVE", "INACTIVE"]) || "ACTIVE",
        organizationId: employee.organizationId ?? "",
        addressType: "PERMANENT" as const,
        addressLine1: employee.address ?? "",
        addressLine2: "",
        city: "",
        state: "",
        pincode: "",
        role: employee.role === "ADMIN" ? ("ADMIN" as const) : ("EMPLOYEE" as const),
      }
    : undefined;

  return (
    <AddEmployeeScreen
      key={employeeEditData?.id ?? "new"}
      organizations={organizations}
      mode={employeeEditData ? "edit" : "create"}
      employee={employeeEditData}
    />
  );
}
