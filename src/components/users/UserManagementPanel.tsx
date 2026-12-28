"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  forwardRef,
  useImperativeHandle,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useVirtualizer } from "@tanstack/react-virtual";
import { readSheet, type CellValue } from "read-excel-file/browser";
import writeExcelFile from "write-excel-file/browser";
import { ASSIGNABLE_ROLES, getRoleLabel } from "@/lib/roles";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { StatCard } from "@/components/ui/StatCard";
import { RoleBadge } from "@/components/users/RoleBadge";
import {
  createUserAction,
  deleteUserAction,
  updateUserAction,
} from "@/features/users/actions";
import { getDailyAttendanceAction } from "@/features/attendance/actions";
import type { DailyAttendanceRow } from "@/features/attendance/schemas";
import type { UserListItem } from "@/features/users/schemas";
import { useToast } from "@/components/ui/ToastProvider";

const roleOptions = ASSIGNABLE_ROLES.map((role) => ({
  value: role,
  label: getRoleLabel(role),
}));

function cellToText(cell: CellValue | null | undefined): string {
  if (cell === null || cell === undefined) return "";
  if (cell instanceof Date) {
    return Number.isNaN(cell.getTime()) ? "" : cell.toISOString().slice(0, 10);
  }
  return String(cell);
}

type UserManagementPanelProps = {
  initialUsers: UserListItem[];
  currentUserId: string;
  todayAttendanceCounts: { present: number; onLeave: number };
  initialOpenMode?: "create" | "edit";
  returnPath?: string;
  hideDefaultControls?: boolean;
  visibleRows?: number;
  fetchCount?: number;
};

type FieldErrors = Partial<
  Record<"name" | "email" | "password" | "role", string>
>;

type ParsedImportRow = {
  rowNumber: number;
  employeeCode: string;
  name: string;
  email: string;
  mobileNumber: string;
  role: string;
  password: string;
  aadhaarNumber: string;
  address: string;
  dateOfBirth: string;
  gender: string;
  fatherOrHusbandName: string;
  maritalStatus: string;
  bloodGroup: string;
  nationality: string;
  designation: string;
  roleCategory: string;
  skillTrade: string;
  employmentType: string;
  dailyWage: string;
  overtimeRate: string;
  salaryType: string;
  pfNumber: string;
  esiNumber: string;
  uanNumber: string;
  workLocation: string;
  supervisor: string;
  status: string;
  currentAddress: string;
  permanentAddress: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  pincode: string;
  document1: string;
  document2: string;
  bankName: string;
  branchName: string;
  bankAccountNumber: string;
  ifscCode: string;
  emergencyContactNumber: string;
  emergencyContactName: string;
  emergencyContactRelation: string;
  employmentStatus: string;
  joiningDate: string;
  labourRate: string;
  labourRateType: string;
  panNumber: string;
  profilePhotoUrl: string;
  headers: string[];
};

export type UserManagementPanelHandle = {
  triggerImportClick: () => void;
  downloadEmployees: () => void;
  goToAddEmployee: () => void;
};

type ClientOption = { value: string; label: string };
type ProjectOption = { id: string; name: string; clientId: string };
type EmployeeAssignment = {
  status: string;
  client: { id: string; name: string };
  project: { id: string; name: string };
  employees: Array<{ employee: { id: string; name: string | null } }>;
};

export const UserManagementPanel = forwardRef<
  UserManagementPanelHandle,
  UserManagementPanelProps
>(function UserManagementPanel(
  {
    initialUsers,
    currentUserId,
    todayAttendanceCounts,
    initialOpenMode,
    returnPath,
    hideDefaultControls,
    visibleRows = 5,
    fetchCount = 5,
  },
  ref,
) {
  const router = useRouter();
  const [selectedClient, setSelectedClient] = useState("");
  const [selectedProject, setSelectedProject] = useState("");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [assignments, setAssignments] = useState<EmployeeAssignment[]>([]);
  const [filteredAttendanceCounts, setFilteredAttendanceCounts] = useState<{
    present: number;
    onLeave: number;
  } | null>(null);
  const [isLoadingFilteredAttendance, setIsLoadingFilteredAttendance] =
    useState(false);
  const [filteredAttendanceError, setFilteredAttendanceError] = useState<
    string | null
  >(null);
  const [assignmentFiltersLoaded, setAssignmentFiltersLoaded] = useState(false);
  const [assignmentFilterError, setAssignmentFilterError] = useState<
    string | null
  >(null);
  const filteredProjects = projects.filter(
    (project) => !selectedClient || project.clientId === selectedClient,
  );
  const monthOptions = Array.from({ length: 24 }, (_, index) => {
    const date = new Date();

    date.setMonth(date.getMonth() - index);

    const value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
      2,
      "0",
    )}`;

    const label = date.toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    });

    return {
      value,
      label,
    };
  });

  const [users, setUsers] = useState<UserListItem[]>(initialUsers);
  const [search, setSearch] = useState("");
  const ROW_HEIGHT = 56;
  const TABLE_HEADER_HEIGHT = 61;
  const INITIAL_VISIBLE_ROWS = Math.max(visibleRows, 1);
  const BATCH_SIZE = Math.max(fetchCount, 1);
  const [nextCursor, setNextCursor] = useState<string | null>(
    initialUsers.length > 0
      ? (initialUsers[initialUsers.length - 1]?.id ?? null)
      : null,
  );
  const [hasMore, setHasMore] = useState(initialUsers.length >= BATCH_SIZE);
  const [isFetchingMore, setIsFetchingMore] = useState(false);
  const hasAssignmentFilter = Boolean(selectedClient || selectedProject);

  useEffect(() => {
    if (!hasAssignmentFilter) {
      setFilteredAttendanceCounts(null);
      setFilteredAttendanceError(null);
      setIsLoadingFilteredAttendance(false);
      return;
    }

    let active = true;
    setFilteredAttendanceCounts(null);
    setFilteredAttendanceError(null);
    setIsLoadingFilteredAttendance(true);

    const loadFilteredAttendance = async () => {
      try {
        const result = await getDailyAttendanceAction({
          date: new Date().toISOString().slice(0, 10),
        });
        if (!active) return;

        if (!result.success) {
          setFilteredAttendanceError(result.error);
          return;
        }

        const matchingRows = (result.data ?? []).filter((row: DailyAttendanceRow) =>
          row.assignments?.some(
            (assignment) =>
              (!selectedClient || assignment.clientId === selectedClient) &&
              (!selectedProject || assignment.projectId === selectedProject),
          ) ??
          Boolean(
            row.clientId &&
              row.projectId &&
              (!selectedClient || row.clientId === selectedClient) &&
              (!selectedProject || row.projectId === selectedProject),
          ),
        );

        setFilteredAttendanceCounts({
          present: matchingRows.filter((row) => row.status === "PRESENT").length,
          onLeave: matchingRows.filter((row) => row.status === "LEAVE").length,
        });
      } catch (error) {
        console.error("Failed to load attendance counts for assignment filter:", error);
        if (active) {
          setFilteredAttendanceError(
            "Unable to load attendance counts for the selected client or project.",
          );
        }
      } finally {
        if (active) setIsLoadingFilteredAttendance(false);
      }
    };

    void loadFilteredAttendance();
    return () => {
      active = false;
    };
  }, [hasAssignmentFilter, selectedClient, selectedProject]);

  useEffect(() => {
    let mounted = true;

    async function loadAssignmentFilters() {
      try {
        const [clientsResponse, projectsResponse, assignmentsResponse] =
          await Promise.all([
            fetch("/api/clients"),
            fetch("/api/projects"),
            fetch("/api/assignments"),
          ]);

        if (
          !clientsResponse.ok ||
          !projectsResponse.ok ||
          !assignmentsResponse.ok
        ) {
          throw new Error("Unable to load client and project filters.");
        }

        const [clientData, projectData, assignmentData] = await Promise.all([
          clientsResponse.json() as Promise<
            Array<{ id: string; name: string }>
          >,
          projectsResponse.json() as Promise<
            Array<{ id: string; name: string; clientId: string }>
          >,
          assignmentsResponse.json() as Promise<EmployeeAssignment[]>,
        ]);

        if (!mounted) return;
        setClients(
          clientData.map((client) => ({
            value: client.id,
            label: client.name,
          })),
        );
        setProjects(projectData);
        setAssignments(assignmentData);
        setAssignmentFiltersLoaded(true);
      } catch (error) {
        console.error("Failed to load employee assignment filters:", error);
        if (mounted) {
          setAssignmentFilterError(
            error instanceof Error
              ? error.message
              : "Unable to load client and project filters.",
          );
        }
      }
    }

    void loadAssignmentFilters();
    return () => {
      mounted = false;
    };
  }, []);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<"create" | "edit">("create");
  const [selectedUser, setSelectedUser] = useState<UserListItem | null>(null);
  const [formValues, setFormValues] = useState({
    id: "",
    name: "",
    email: "",
    role: "ADMIN",
    password: "",
  });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  // status messages are now shown with the global toast
  const [isPending, startTransition] = useTransition();
  const toast = useToast();
  const isCreateScreen = isFormOpen && mode === "create";
  const isEditScreen = isFormOpen && mode === "edit";

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return users.filter((user) => {
      const matchesSearch =
        !query ||
        user.name.toLowerCase().includes(query) ||
        user.email.toLowerCase().includes(query) ||
        user.role.toLowerCase().includes(query);
      if (!matchesSearch) return false;
      if (!hasAssignmentFilter) return true;

      return assignments.some(
        (assignment) =>
          assignment.status === "ACTIVE" &&
          (!selectedClient || assignment.client.id === selectedClient) &&
          (!selectedProject || assignment.project.id === selectedProject) &&
          assignment.employees.some(
            ({ employee }) => employee.id === user.id,
          ),
      );
    });
  }, [
    search,
    users,
    assignments,
    hasAssignmentFilter,
    selectedClient,
    selectedProject,
  ]);

  const fetchNextUsers = useCallback(async () => {
    if (isFetchingMore || !hasMore || !nextCursor) return;

    setIsFetchingMore(true);

    try {
      const response = await fetch(
        `/api/employees?cursor=${encodeURIComponent(nextCursor)}&limit=${BATCH_SIZE}`,
        {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
          },
        },
      );

      if (!response.ok) {
        throw new Error("Unable to load more employees.");
      }

      const payload = (await response.json()) as {
        data: UserListItem[];
        nextCursor: string | null;
        hasMore: boolean;
      };

      setUsers((current) => {
        const seen = new Set(current.map((user) => user.id));
        const merged = [...current];

        payload.data.forEach((user) => {
          if (!seen.has(user.id)) {
            merged.push(user);
            seen.add(user.id);
          }
        });

        return merged;
      });

      setNextCursor(payload.nextCursor ?? null);
      setHasMore(Boolean(payload.hasMore));
    } catch (error) {
      console.error("Failed to fetch more employees:", error);
      setHasMore(false);
      toast.error("Unable to load more employees.");
    } finally {
      setIsFetchingMore(false);
    }
  }, [isFetchingMore, hasMore, nextCursor, BATCH_SIZE, toast]);

  const rowVirtualizer = useVirtualizer({
    count: filteredUsers.length,
    estimateSize: () => ROW_HEIGHT,
    overscan: 6,
    getScrollElement: () => tableScrollRef.current,
  });

  const tableViewportHeight =
    TABLE_HEADER_HEIGHT +
    (filteredUsers.length === 0
      ? 84
      : Math.min(filteredUsers.length, INITIAL_VISIBLE_ROWS) * ROW_HEIGHT);

  useEffect(() => {
    if (
      assignmentFiltersLoaded &&
      hasAssignmentFilter &&
      filteredUsers.length < INITIAL_VISIBLE_ROWS &&
      hasMore &&
      !isFetchingMore
    ) {
      void fetchNextUsers();
    }
  }, [
    assignmentFiltersLoaded,
    hasAssignmentFilter,
    filteredUsers.length,
    INITIAL_VISIBLE_ROWS,
    hasMore,
    isFetchingMore,
    fetchNextUsers,
  ]);

  const handleTableScroll = () => {
    const element = tableScrollRef.current;
    if (!element || !hasMore || isFetchingMore) return;

    const nearEndThreshold = element.scrollHeight * 0.8;
    if (element.scrollTop + element.clientHeight >= nearEndThreshold) {
      void fetchNextUsers();
    }
  };

  const resetForm = () => {
    setFormValues({ id: "", name: "", email: "", role: "ADMIN", password: "" });
    setFieldErrors({});
    setSelectedUser(null);
  };

  const openCreateForm = () => {
    setMode("create");
    resetForm();
    setIsFormOpen(true);
  };

  const goToAddEmployee = () => {
    router.push("/dashboard/super-admin/employees/add");
  };

  const getRoleValue = (value: string) => {
    const normalized = value?.trim().toUpperCase();
    return ASSIGNABLE_ROLES.includes(
      normalized as (typeof ASSIGNABLE_ROLES)[number],
    )
      ? (normalized as (typeof ASSIGNABLE_ROLES)[number])
      : "EMPLOYEE";
  };

  const parseImportedRows = (rows: Array<Record<string, unknown>>) => {
    const normalizeHeader = (value: string) =>
      value
        .replace(/^\uFEFF/, "")
        .trim()
        .toLowerCase()
        .replace(/[\r\n\t_\-.\/]+/g, " ")
        .replace(/[^a-z0-9 ]/g, "")
        .replace(/\s+/g, " ")
        .trim();

    const getField = (normalized: Record<string, string>, keys: string[]) => {
      const aliases = keys.map(normalizeHeader);
      for (const alias of aliases) {
        const exactValue = normalized[alias];
        if (exactValue) return exactValue;

        const matchingKey = Object.keys(normalized).find(
          (key) => key.startsWith(`${alias} `) || key.endsWith(` ${alias}`),
        );
        if (matchingKey && normalized[matchingKey])
          return normalized[matchingKey];
      }
      return "";
    };

    const getExactField = (
      normalized: Record<string, string>,
      keys: string[],
    ) =>
      keys
        .map(normalizeHeader)
        .map((key) => normalized[key] || "")
        .find(Boolean) ?? "";

    const normalizeImportedStatus = (value: string) => {
      const normalized = value
        .trim()
        .toUpperCase()
        .replace(/[\s-]+/g, "_");
      if (normalized === "ASSIGNED") return "ASSIGNED";
      if (normalized === "AVAILABLE" || normalized === "ACTIVE")
        return "AVAILABLE";
      return "AVAILABLE";
    };

    return rows.map((row: Record<string, unknown>, index: number) => {
      const normalized = Object.fromEntries(
        Object.entries(row).map(([key, value]) => [
          normalizeHeader(key),
          String(value ?? "").trim(),
        ]),
      ) as Record<string, string>;

      const headers = Object.keys(row).map((key) =>
        normalizeHeader(String(key)),
      );

      const employeeCode = getField(normalized, [
        "employee id",
        "employee_id",
        "employee code",
        "employee_code",
        "code",
        "id",
      ]).toUpperCase();

      const getText = (keys: string[]) =>
        getField(normalized, keys).replace(/\s+/g, " ").trim();

      const importedLabourRate = getText([
        "labour rate",
        "labor rate",
        "labourrate",
      ]);
      const importedLabourRateType = getText([
        "labour rate type",
        "labourratetype",
        "rate type",
        "salary type",
      ]);
      const isLabourRateType = [
        "DAILY_WAGE",
        "PER_DAY_RATE",
        "DAILY WAGE",
        "PER DAY RATE",
      ].includes(importedLabourRate.toUpperCase());

      return {
        rowNumber: index + 2,
        employeeCode,
        name: getText(["name", "full name", "employee name"]),
        email: getText(["email", "email address"]),
        mobileNumber: getText([
          "mobile",
          "mobile number",
          "mobilenumber",
          "phone",
          "phone number",
          "contact",
          "contact number",
          "cellphone",
        ]),
        role: getRoleValue(
          getText(["role", "userrole", "user role", "employee role"]),
        ),
        password: getText([
          "password",
          "pass",
          "login password",
          "temporary password",
        ]),
        aadhaarNumber: getText([
          "aadhaar number",
          "aadhaar",
          "aadhar number",
          "aadhar",
        ]),
        address: getText(["address", "current address", "present address"]),
        dateOfBirth: getText([
          "date of birth",
          "dob",
          "birthdate",
          "birth date",
        ]),
        gender: getText(["gender", "sex"]),
        fatherOrHusbandName: getText([
          "father or husband name",
          "father name",
          "husband name",
          "parent name",
        ]),
        maritalStatus: getText(["marital status", "marital"]),
        bloodGroup: getText(["blood group", "bloodgroup"]),
        nationality: getText(["nationality", "country"]),
        designation: getText(["designation", "job title", "title"]),
        roleCategory: getText(["role category", "rolecategory"]),
        skillTrade: getText(["skill trade", "skilltrade", "trade"]),
        employmentType: getText(["employment type", "employmenttype", "type"]),
        dailyWage: getText(["daily wage", "dailywage", "wage"]),
        overtimeRate: getText([
          "overtime rate",
          "overtime_rate",
          "overtimerate",
        ]),
        salaryType: getText(["salary type", "salarytype"]),
        pfNumber: getText(["pf number", "pfnumber"]),
        esiNumber: getText(["esi number", "esinumber"]),
        uanNumber: getText(["uan number", "uannumber"]),
        workLocation: getText(["work location", "worklocation"]),
        supervisor: getText(["supervisor", "reporting manager", "manager"]),
        status: normalizeImportedStatus(
          getExactField(normalized, [
            "status",
            "employee status",
            "availability status",
          ]),
        ),
        currentAddress: getText(["current address", "address"]),
        permanentAddress: getText([
          "permanent address",
          "permanentaddress",
          "residential address",
        ]),
        addressLine1: getText(["address line 1", "addressline1"]),
        addressLine2: getText(["address line 2", "addressline2"]),
        city: getText(["city"]),
        state: getText(["state"]),
        pincode: getText(["pincode", "pin code", "postal code", "zip"]),
        document1: getText(["document1", "document 1", "doc1"]),
        document2: getText(["document2", "document 2", "doc2"]),
        bankName: getText(["bank name", "bankname"]),
        branchName: getText(["branch name", "branchname"]),
        bankAccountNumber: getText([
          "bank account number",
          "bankaccountnumber",
          "account number",
          "accountno",
        ]),
        ifscCode: getText(["ifsc code", "ifsc"]),
        emergencyContactNumber: getText([
          "emergency contact number",
          "emergencycontactnumber",
          "emergency phone",
        ]),
        emergencyContactName: getText([
          "emergency contact name",
          "emergencycontactname",
        ]),
        emergencyContactRelation: getText([
          "emergency contact relation",
          "emergencycontactrelation",
        ]),
        employmentStatus: getText(["employment status", "employmentstatus"]),
        joiningDate: getText(["joining date", "start date", "date of joining"]),
        labourRate: isLabourRateType ? "" : importedLabourRate,
        labourRateType: isLabourRateType
          ? importedLabourRate
          : importedLabourRateType,
        panNumber: getText(["pan number", "pan", "pan number"]),
        profilePhotoUrl: getText([
          "profile photo url",
          "profilephotourl",
          "photo url",
        ]),
        headers,
      };
    });
  };

  const createUsersFromWorkbook = async (file: File) => {
    const sheetRows = await readSheet(file);
    const [headerRow, ...dataRows] = sheetRows;

    if (!headerRow || headerRow.length === 0) {
      throw new Error("No worksheet found in the selected file.");
    }

    const headers = headerRow.map((cell) => cellToText(cell));
    const rows: Array<Record<string, unknown>> = dataRows
      .filter((row) => row.some((cell) => cell !== null && cell !== ""))
      .map((row) => {
        const record: Record<string, unknown> = {};
        headers.forEach((header, index) => {
          if (!header) return;
          record[header] = cellToText(row[index] ?? null);
        });
        return record;
      });

    return parseImportedRows(rows);
  };

  const [importSummary, setImportSummary] = useState<{
    created: number;
    updated: number;
    unchanged: number;
    errors: string[];
  } | null>(null);

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleDownloadEmployees = async () => {
    const exportHeaders = [
      "employee id",
      "name",
      "email",
      "password",
      "role",
      "mobile number",
      "aadhaar number",
      "address",
      "date of birth",
      "gender",
      "father or husband name",
      "marital status",
      "blood group",
      "nationality",
      "designation",
      "role category",
      "skill trade",
      "employment type",
      "daily wage",
      "overtime rate",
      "salary type",
      "pf number",
      "esi number",
      "uan number",
      "work location",
      "supervisor",
      "status",
      "current address",
      "permanent address",
      "address line 1",
      "address line 2",
      "city",
      "state",
      "pincode",
      "document1",
      "document2",
      "bank name",
      "branch name",
      "bank account number",
      "ifsc code",
      "emergency contact number",
      "emergency contact name",
      "emergency contact relation",
      "employment status",
      "joining date",
      "labour rate",
      "labour rate type",
      "pan number",
      "profile photo url",
    ] as const;

    const sheetRows = users.map((user) => ({
      "employee id": user.employeeCode ?? "",
      name: user.name ?? "",
      email: user.email ?? "",
      password: "",
      role: user.role ?? "EMPLOYEE",
      "mobile number": user.mobileNumber ?? "",
      "aadhaar number": user.aadhaarNumber ?? "",
      address: user.address ?? "",
      "date of birth": user.dateOfBirth ?? "",
      gender: user.gender ?? "",
      "father or husband name": user.fatherOrHusbandName ?? "",
      "marital status": user.maritalStatus ?? "",
      "blood group": user.bloodGroup ?? "",
      nationality: user.nationality ?? "",
      designation: user.designation ?? "",
      "role category": user.roleCategory ?? "",
      "skill trade": user.skillTrade ?? "",
      "employment type": user.employmentType ?? "",
      "daily wage": user.dailyWage ?? "",
      "overtime rate": user.overtimeRate ?? "",
      "salary type": user.salaryType ?? "",
      "pf number": user.pfNumber ?? "",
      "esi number": user.esiNumber ?? "",
      "uan number": user.uanNumber ?? "",
      "work location": user.workLocation ?? "",
      supervisor: user.supervisor ?? "",
      status: user.status ?? "",
      "current address": user.currentAddress ?? "",
      "permanent address": user.permanentAddress ?? "",
      "address line 1": user.addressLine1 ?? "",
      "address line 2": user.addressLine2 ?? "",
      city: user.city ?? "",
      state: user.state ?? "",
      pincode: user.pincode ?? "",
      document1: user.document1 ?? "",
      document2: user.document2 ?? "",
      "bank name": user.bankName ?? "",
      "branch name": user.branchName ?? "",
      "bank account number": user.bankAccountNumber ?? "",
      "ifsc code": user.ifscCode ?? "",
      "emergency contact number": user.emergencyContactNumber ?? "",
      "emergency contact name": user.emergencyContactName ?? "",
      "emergency contact relation": user.emergencyContactRelation ?? "",
      "employment status": user.employmentStatus ?? "",
      "joining date": user.joiningDate ?? "",
      "labour rate": user.labourRate ?? "",
      "labour rate type": user.labourRateType ?? "",
      "pan number": user.panNumber ?? "",
      "profile photo url": user.profilePhotoUrl ?? "",
    }));

    const exportRows: string[][] = [
      [...exportHeaders],
      ...sheetRows.map((row) =>
        exportHeaders.map((header) => String(row[header] ?? "")),
      ),
    ];

    const dateStamp = new Date().toISOString().slice(0, 10);
    try {
      await writeExcelFile(exportRows, { sheet: "Employees" }).toFile(
        `employees-${dateStamp}.xlsx`,
      );
    } catch (error) {
      console.error("Failed to export employees:", error);
      toast.error("Unable to export employees.");
    }
  };

  const handleParsedImportRows = async (rows: ParsedImportRow[]) => {
    const createdUsers: UserListItem[] = [];
    const updatedUsers: UserListItem[] = [];
    const errors: string[] = [];
    const seenEmployeeCodes = new Set<string>();

    const existingUsersByCode = new Map<string, UserListItem>();
    const existingUsersByEmail = new Map<string, UserListItem>();
    users.forEach((user) => {
      if (user.employeeCode) {
        existingUsersByCode.set(user.employeeCode.toUpperCase(), user);
      }
      existingUsersByEmail.set(user.email.toLowerCase(), user);
    });

    const normalize = (value: string | undefined | null) =>
      String(value ?? "")
        .trim()
        .toLowerCase();
    const rowHasChanges = (existing: UserListItem, row: ParsedImportRow) => {
      const existingValue = (value?: string | null) => normalize(value);
      const rowValue = (value: string) => normalize(value);

      if (existingValue(existing.name) !== rowValue(row.name)) return true;
      if (existingValue(existing.email) !== rowValue(row.email)) return true;
      if (existingValue(existing.mobileNumber) !== rowValue(row.mobileNumber))
        return true;
      if (existingValue(existing.employeeCode) !== rowValue(row.employeeCode))
        return true;
      if (existingValue(existing.role) !== rowValue(row.role)) return true;
      if (row.password.trim().length > 0) return true;
      if (existingValue(existing.aadhaarNumber) !== rowValue(row.aadhaarNumber))
        return true;
      if (existingValue(existing.address) !== rowValue(row.address))
        return true;
      if (existingValue(existing.dateOfBirth) !== rowValue(row.dateOfBirth))
        return true;
      if (existingValue(existing.gender) !== rowValue(row.gender)) return true;
      if (
        existingValue(existing.fatherOrHusbandName) !==
        rowValue(row.fatherOrHusbandName)
      )
        return true;
      if (existingValue(existing.maritalStatus) !== rowValue(row.maritalStatus))
        return true;
      if (existingValue(existing.bloodGroup) !== rowValue(row.bloodGroup))
        return true;
      if (existingValue(existing.nationality) !== rowValue(row.nationality))
        return true;
      if (existingValue(existing.designation) !== rowValue(row.designation))
        return true;
      if (existingValue(existing.roleCategory) !== rowValue(row.roleCategory))
        return true;
      if (existingValue(existing.skillTrade) !== rowValue(row.skillTrade))
        return true;
      if (
        existingValue(existing.employmentType) !== rowValue(row.employmentType)
      )
        return true;
      if (existingValue(existing.dailyWage) !== rowValue(row.dailyWage))
        return true;
      if (existingValue(existing.overtimeRate) !== rowValue(row.overtimeRate))
        return true;
      if (existingValue(existing.salaryType) !== rowValue(row.salaryType))
        return true;
      if (existingValue(existing.pfNumber) !== rowValue(row.pfNumber))
        return true;
      if (existingValue(existing.esiNumber) !== rowValue(row.esiNumber))
        return true;
      if (existingValue(existing.uanNumber) !== rowValue(row.uanNumber))
        return true;
      if (existingValue(existing.workLocation) !== rowValue(row.workLocation))
        return true;
      if (existingValue(existing.supervisor) !== rowValue(row.supervisor))
        return true;
      if (existingValue(existing.status) !== rowValue(row.status)) return true;
      if (
        existingValue(existing.currentAddress) !== rowValue(row.currentAddress)
      )
        return true;
      if (
        existingValue(existing.permanentAddress) !==
        rowValue(row.permanentAddress)
      )
        return true;
      if (existingValue(existing.addressLine1) !== rowValue(row.addressLine1))
        return true;
      if (existingValue(existing.addressLine2) !== rowValue(row.addressLine2))
        return true;
      if (existingValue(existing.city) !== rowValue(row.city)) return true;
      if (existingValue(existing.state) !== rowValue(row.state)) return true;
      if (existingValue(existing.pincode) !== rowValue(row.pincode))
        return true;
      if (existingValue(existing.document1) !== rowValue(row.document1))
        return true;
      if (existingValue(existing.document2) !== rowValue(row.document2))
        return true;
      if (existingValue(existing.bankName) !== rowValue(row.bankName))
        return true;
      if (existingValue(existing.branchName) !== rowValue(row.branchName))
        return true;
      if (
        existingValue(existing.bankAccountNumber) !==
        rowValue(row.bankAccountNumber)
      )
        return true;
      if (existingValue(existing.ifscCode) !== rowValue(row.ifscCode))
        return true;
      if (
        existingValue(existing.emergencyContactNumber) !==
        rowValue(row.emergencyContactNumber)
      )
        return true;
      if (
        existingValue(existing.emergencyContactName) !==
        rowValue(row.emergencyContactName)
      )
        return true;
      if (
        existingValue(existing.emergencyContactRelation) !==
        rowValue(row.emergencyContactRelation)
      )
        return true;
      if (
        existingValue(existing.employmentStatus) !==
        rowValue(row.employmentStatus)
      )
        return true;
      if (existingValue(existing.joiningDate) !== rowValue(row.joiningDate))
        return true;
      if (existingValue(existing.labourRate) !== rowValue(row.labourRate))
        return true;
      if (
        existingValue(existing.labourRateType) !== rowValue(row.labourRateType)
      )
        return true;
      if (existingValue(existing.panNumber) !== rowValue(row.panNumber))
        return true;
      if (
        existingValue(existing.profilePhotoUrl) !==
        rowValue(row.profilePhotoUrl)
      )
        return true;
      return false;
    };

    const buildUpdatePayload = (
      existing: UserListItem,
      row: ParsedImportRow,
    ) => {
      const payload: Record<string, string | undefined> = {
        id: existing.id,
        name: row.name || existing.name,
        email: row.email || existing.email,
        role: row.role || existing.role,
        mobileNumber: row.mobileNumber || existing.mobileNumber || "",
        employeeCode: row.employeeCode || existing.employeeCode || "",
        aadhaarNumber: row.aadhaarNumber || existing.aadhaarNumber || "",
        address: row.address || existing.address || "",
        dateOfBirth: row.dateOfBirth || existing.dateOfBirth || "",
        gender: row.gender || existing.gender || "",
        fatherOrHusbandName:
          row.fatherOrHusbandName || existing.fatherOrHusbandName || "",
        maritalStatus: row.maritalStatus || existing.maritalStatus || "",
        bloodGroup: row.bloodGroup || existing.bloodGroup || "",
        nationality: row.nationality || existing.nationality || "",
        designation: row.designation || existing.designation || "",
        roleCategory: row.roleCategory || existing.roleCategory || "",
        skillTrade: row.skillTrade || existing.skillTrade || "",
        employmentType: row.employmentType || existing.employmentType || "",
        dailyWage: row.dailyWage || existing.dailyWage || "",
        overtimeRate: row.overtimeRate || existing.overtimeRate || "",
        salaryType: row.salaryType || existing.salaryType || "",
        pfNumber: row.pfNumber || existing.pfNumber || "",
        esiNumber: row.esiNumber || existing.esiNumber || "",
        uanNumber: row.uanNumber || existing.uanNumber || "",
        workLocation: row.workLocation || existing.workLocation || "",
        supervisor: row.supervisor || existing.supervisor || "",
        status: row.status || existing.status || "",
        currentAddress: row.currentAddress || existing.currentAddress || "",
        permanentAddress:
          row.permanentAddress || existing.permanentAddress || "",
        addressLine1: row.addressLine1 || existing.addressLine1 || "",
        addressLine2: row.addressLine2 || existing.addressLine2 || "",
        city: row.city || existing.city || "",
        state: row.state || existing.state || "",
        pincode: row.pincode || existing.pincode || "",
        document1: row.document1 || existing.document1 || "",
        document2: row.document2 || existing.document2 || "",
        bankName: row.bankName || existing.bankName || "",
        branchName: row.branchName || existing.branchName || "",
        bankAccountNumber:
          row.bankAccountNumber || existing.bankAccountNumber || "",
        ifscCode: row.ifscCode || existing.ifscCode || "",
        emergencyContactNumber:
          row.emergencyContactNumber || existing.emergencyContactNumber || "",
        emergencyContactName:
          row.emergencyContactName || existing.emergencyContactName || "",
        emergencyContactRelation:
          row.emergencyContactRelation ||
          existing.emergencyContactRelation ||
          "",
        employmentStatus:
          row.employmentStatus || existing.employmentStatus || "",
        joiningDate: row.joiningDate || existing.joiningDate || "",
        labourRate: row.labourRate || existing.labourRate || "",
        labourRateType: row.labourRateType || existing.labourRateType || "",
        panNumber: row.panNumber || existing.panNumber || "",
        profilePhotoUrl: row.profilePhotoUrl || existing.profilePhotoUrl || "",
      };
      if (row.password.trim().length > 0) {
        payload.password = row.password;
      }
      return payload;
    };

    for (const row of rows) {
      const employeeCode = normalize(row.employeeCode).toUpperCase();
      if (!employeeCode) {
        errors.push(`Row ${row.rowNumber}: Missing employee id.`);
        continue;
      }

      if (seenEmployeeCodes.has(employeeCode)) {
        continue;
      }
      seenEmployeeCodes.add(employeeCode);

      const existingUser =
        existingUsersByCode.get(employeeCode) ||
        existingUsersByEmail.get(row.email.toLowerCase());

      if (!existingUser) {
        if (!row.name || !row.email) {
          errors.push(
            `Row ${row.rowNumber}: Missing required columns (employee id, name, email).`,
          );
          continue;
        }

        const result = await createUserAction({
          name: row.name,
          email: row.email,
          password: row.password,
          role: row.role,
          mobileNumber: row.mobileNumber || undefined,
          employeeCode,
          aadhaarNumber: row.aadhaarNumber || undefined,
          address: row.address || undefined,
          dateOfBirth: row.dateOfBirth || undefined,
          gender: row.gender || undefined,
          fatherOrHusbandName: row.fatherOrHusbandName || undefined,
          maritalStatus: row.maritalStatus || undefined,
          bloodGroup: row.bloodGroup || undefined,
          nationality: row.nationality || undefined,
          designation: row.designation || undefined,
          roleCategory: row.roleCategory || undefined,
          skillTrade: row.skillTrade || undefined,
          employmentType: row.employmentType || undefined,
          dailyWage: row.dailyWage || undefined,
          overtimeRate: row.overtimeRate || undefined,
          salaryType: row.salaryType || undefined,
          pfNumber: row.pfNumber || undefined,
          esiNumber: row.esiNumber || undefined,
          uanNumber: row.uanNumber || undefined,
          workLocation: row.workLocation || undefined,
          supervisor: row.supervisor || undefined,
          status: row.status || undefined,
          currentAddress: row.currentAddress || undefined,
          permanentAddress: row.permanentAddress || undefined,
          addressLine1: row.addressLine1 || undefined,
          addressLine2: row.addressLine2 || undefined,
          city: row.city || undefined,
          state: row.state || undefined,
          pincode: row.pincode || undefined,
          document1: row.document1 || undefined,
          document2: row.document2 || undefined,
          bankName: row.bankName || undefined,
          branchName: row.branchName || undefined,
          bankAccountNumber: row.bankAccountNumber || undefined,
          ifscCode: row.ifscCode || undefined,
          emergencyContactNumber: row.emergencyContactNumber || undefined,
          emergencyContactName: row.emergencyContactName || undefined,
          emergencyContactRelation: row.emergencyContactRelation || undefined,
          employmentStatus: row.employmentStatus || undefined,
          joiningDate: row.joiningDate || undefined,
          labourRate: row.labourRate || undefined,
          labourRateType: row.labourRateType || undefined,
          panNumber: row.panNumber || undefined,
          profilePhotoUrl: row.profilePhotoUrl || undefined,
          headers: row.headers,
        });

        if (result.success && result.data) {
          createdUsers.push(result.data);
          existingUsersByCode.set(employeeCode, result.data);
        }
        continue;
      }

      if (!rowHasChanges(existingUser, row)) {
        continue;
      }

      const updatePayload = buildUpdatePayload(existingUser, row);
      const result = await updateUserAction({
        ...updatePayload,
        aadhaarNumber: row.aadhaarNumber || undefined,
        address: row.address || undefined,
        dateOfBirth: row.dateOfBirth || undefined,
        gender: row.gender || undefined,
        fatherOrHusbandName: row.fatherOrHusbandName || undefined,
        maritalStatus: row.maritalStatus || undefined,
        bloodGroup: row.bloodGroup || undefined,
        nationality: row.nationality || undefined,
        designation: row.designation || undefined,
        roleCategory: row.roleCategory || undefined,
        skillTrade: row.skillTrade || undefined,
        employmentType: row.employmentType || undefined,
        dailyWage: row.dailyWage || undefined,
        overtimeRate: row.overtimeRate || undefined,
        salaryType: row.salaryType || undefined,
        pfNumber: row.pfNumber || undefined,
        esiNumber: row.esiNumber || undefined,
        uanNumber: row.uanNumber || undefined,
        workLocation: row.workLocation || undefined,
        supervisor: row.supervisor || undefined,
        status: row.status || undefined,
        currentAddress: row.currentAddress || undefined,
        permanentAddress: row.permanentAddress || undefined,
        addressLine1: row.addressLine1 || undefined,
        addressLine2: row.addressLine2 || undefined,
        city: row.city || undefined,
        state: row.state || undefined,
        pincode: row.pincode || undefined,
        document1: row.document1 || undefined,
        document2: row.document2 || undefined,
        bankName: row.bankName || undefined,
        branchName: row.branchName || undefined,
        bankAccountNumber: row.bankAccountNumber || undefined,
        ifscCode: row.ifscCode || undefined,
        emergencyContactNumber: row.emergencyContactNumber || undefined,
        emergencyContactName: row.emergencyContactName || undefined,
        emergencyContactRelation: row.emergencyContactRelation || undefined,
        employmentStatus: row.employmentStatus || undefined,
        joiningDate: row.joiningDate || undefined,
        labourRate: row.labourRate || undefined,
        labourRateType: row.labourRateType || undefined,
        panNumber: row.panNumber || undefined,
        profilePhotoUrl: row.profilePhotoUrl || undefined,
        headers: row.headers,
      });

      if (!result.success) {
        const fieldErrors = result.fieldErrors;
        if (fieldErrors) {
          const fieldMessage = Object.values(fieldErrors).flat().join(" • ");
          errors.push(`Row ${row.rowNumber}: ${fieldMessage}`);
        } else {
          errors.push(
            `Row ${row.rowNumber}: ${result.error || "Update failed."}`,
          );
        }
        continue;
      }

      if (result.data) {
        updatedUsers.push(result.data);
        existingUsersByCode.set(employeeCode, result.data);
      }
    }

    let unchangedRows = 0;
    const changedSet = new Set<string>();

    if (createdUsers.length > 0 || updatedUsers.length > 0) {
      setUsers((current) => {
        const changedUsers = new Map<string, UserListItem>();
        [...createdUsers, ...updatedUsers].forEach((user) =>
          changedUsers.set(user.id, user),
        );

        const updatedCurrent = current.map((user) => {
          const changed = changedUsers.get(user.id);
          if (changed) {
            changedSet.add(user.id);
          }
          return changed ?? user;
        });

        const addedUsers = createdUsers.filter(
          (user) => !current.some((currentUser) => currentUser.id === user.id),
        );
        unchangedRows = current.length - changedSet.size;
        return [...addedUsers, ...updatedCurrent];
      });
    } else {
      unchangedRows = rows.filter((row) => {
        const employeeCode = row.employeeCode.trim().toUpperCase();
        return existingUsersByCode.has(employeeCode);
      }).length;
    }

    if (createdUsers.length > 0) {
      toast.success(
        `Imported ${createdUsers.length} new ${createdUsers.length === 1 ? "user" : "users"}.`,
      );
    }

    if (updatedUsers.length > 0) {
      toast.success(
        `Updated ${updatedUsers.length} existing ${updatedUsers.length === 1 ? "user" : "users"}.`,
      );
    }

    if (
      createdUsers.length === 0 &&
      updatedUsers.length === 0 &&
      errors.length === 0
    ) {
      toast.success("No changes detected in the imported sheet.");
    }

    setImportSummary({
      created: createdUsers.length,
      updated: updatedUsers.length,
      unchanged: unchangedRows,
      errors,
    });

    if (errors.length > 0) {
      toast.error(errors.join(" "));
    }
  };

  const handleImportFile = async (file: File) => {
    const rows = await createUsersFromWorkbook(file);
    await handleParsedImportRows(rows);
  };

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      await handleImportFile(file);
    } catch (error) {
      if (error instanceof Error) {
        toast.error(error.message);
      } else {
        toast.error("Unable to import the file. Please try again.");
      }
    } finally {
      event.target.value = "";
    }
  };

  const openEditForm = (user: UserListItem) => {
    router.push(
      `/dashboard/super-admin/employees/add?editId=${encodeURIComponent(user.id)}`,
    );
  };

  useEffect(() => {
    if (initialOpenMode === "create") {
      setMode("create");
      resetForm();
      setIsFormOpen(true);
    }
  }, [initialOpenMode]);

  const closeForm = () => {
    if (returnPath && isFormOpen && mode === "create") {
      router.push(returnPath);
      return;
    }

    setIsFormOpen(false);
    resetForm();
  };

  const handleChange = (field: keyof typeof formValues, value: string) => {
    setFormValues((current) => ({ ...current, [field]: value }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFieldErrors({});

    startTransition(async () => {
      try {
        if (mode === "create") {
          const result = await createUserAction({
            name: formValues.name,
            email: formValues.email,
            password: formValues.password,
            role: formValues.role,
          });

          if (!result.success) {
            if (result.fieldErrors) {
              const fe = result.fieldErrors as Record<string, string[]>;
              setFieldErrors(fe as FieldErrors);
              const msg = Object.values(fe).flat().join(" • ");
              toast.error(msg || result.error || "Unable to create user.");
            } else {
              toast.error(result.error || "Unable to create user.");
            }
            return;
          }

          const created = result.data as UserListItem | undefined;
          if (created) setUsers((current) => [created, ...current]);
          toast.success("User created successfully.");
          if (returnPath) {
            router.push(returnPath);
            return;
          }
          resetForm();
          closeForm();
          return;
        }

        const result = await updateUserAction({
          id: formValues.id,
          name: formValues.name,
          email: formValues.email,
          password: formValues.password,
          role: formValues.role,
        });

        if (!result.success) {
          if (result.fieldErrors) {
            const fe = result.fieldErrors as Record<string, string[]>;
            setFieldErrors(fe as FieldErrors);
            const msg = Object.values(fe).flat().join(" • ");
            toast.error(msg || result.error || "Unable to update user.");
          } else {
            toast.error(result.error || "Unable to update user.");
          }
          return;
        }

        {
          const updated = result.data as UserListItem | undefined;
          if (updated) {
            setUsers((current) =>
              current.map((user) => (user.id === updated.id ? updated : user)),
            );
          }
        }
        toast.success("User updated successfully.");
        if (returnPath) {
          router.push(returnPath);
          return;
        }
        closeForm();
      } catch (error) {
        toast.error("Unable to save changes. Please try again.");
      }
    });
  };

  const handleDelete = async (userId: string) => {
    if (
      !window.confirm("Are you sure you want to permanently delete this user?")
    ) {
      return;
    }

    startTransition(async () => {
      try {
        const result = await deleteUserAction({ id: userId });

        if (!result.success) {
          toast.error(result.error || "Unable to delete user.");
          return;
        }

        setUsers((current) => current.filter((user) => user.id !== userId));
        toast.success("User deleted successfully.");
      } catch (error) {
        toast.error("Unable to delete user. Please try again.");
      }
    });
  };

  // expose imperative methods that call the internal handlers
  useImperativeHandle(ref, () => ({
    triggerImportClick: () => fileInputRef.current?.click(),
    downloadEmployees: handleDownloadEmployees,
    goToAddEmployee: goToAddEmployee,
    openCreateForm: openCreateForm,
  }));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total Employees"
          value={filteredUsers.length}
          iconBgClassName="bg-blue-50"
          iconClassName="text-blue-600"
          icon={
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-full w-full"
            >
              <path
                d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="9" cy="7" r="4" />
              <path
                d="M22 21v-2a4 4 0 0 0-3-3.87"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M16 3.13a4 4 0 0 1 0 7.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          }
        />

        <StatCard
          title="Present"
          value={
            hasAssignmentFilter
              ? isLoadingFilteredAttendance
                ? "..."
                : filteredAttendanceError
                  ? "—"
                  : (filteredAttendanceCounts?.present ?? 0)
              : todayAttendanceCounts.present
          }
          iconBgClassName="bg-emerald-50"
          iconClassName="text-emerald-500"
          icon={
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-full w-full"
            >
              <rect x="5" y="3" width="14" height="16" rx="2" />
              <path d="M9 7h6M9 11h4" strokeLinecap="round" />
              <circle cx="16" cy="17" r="3" fill="white" />
              <path
                d="m14.8 17 0.8 0.8 1.6-1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          }
        />

        <StatCard
          title="On Leave"
          value={
            hasAssignmentFilter
              ? isLoadingFilteredAttendance
                ? "..."
                : filteredAttendanceError
                  ? "—"
                  : (filteredAttendanceCounts?.onLeave ?? 0)
              : todayAttendanceCounts.onLeave
          }
          iconBgClassName="bg-orange-50"
          iconClassName="text-orange-500"
          icon={
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-full w-full"
            >
              <rect x="3" y="4" width="18" height="17" rx="2" />
              <path d="M16 2v4M8 2v4M3 10h18" />
              <path d="M8 14h3" strokeLinecap="round" />
              <circle cx="17" cy="17" r="3" fill="white" />
              <path
                d="M17 15.5v1.8l1.1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          }
        />

        <StatCard
          title="Inactive"
          value={
            users.filter(
              (user) =>
                user.employmentStatus?.toUpperCase() === "INACTIVE" ||
                user.status?.toUpperCase() === "INACTIVE",
            ).length
          }
          iconBgClassName="bg-rose-50"
          iconClassName="text-rose-500"
          icon={
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-full w-full"
            >
              <path d="M6 3h9l4 4v14H6z" />
              <path d="M15 3v5h4" />
              <path d="M9 12h6M9 15h4" strokeLinecap="round" />
              <circle cx="17" cy="17" r="3" fill="white" />
              <path
                d="m15.8 15.8 2.4 2.4M18.2 15.8l-2.4 2.4"
                strokeLinecap="round"
              />
            </svg>
          }
        />
      </div>

      {filteredAttendanceError ? (
        <p
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          {filteredAttendanceError}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-card">
        <div className="flex flex-col gap-3 border-b border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
          {!isFormOpen ? (
            <>
              <Input
                type="search"
                placeholder="Search by name, email, or role"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="h-[50]"
                containerClassName="flex-1"
              />

              <Select
                label="Client"
                name="client"
                variant="filter"
                options={[{ value: "", label: "All Clients" }, ...clients]}
                value={selectedClient}
                onChange={(event) => {
                  setSelectedClient(event.target.value);
                  setSelectedProject("");
                }}
              />

              <Select
                label="Project / Site"
                name="project"
                variant="filter"
                options={[
                  { value: "", label: "All Projects" },
                  ...filteredProjects.map((project) => ({
                    value: project.id,
                    label: project.name,
                  })),
                ]}
                value={selectedProject}
                onChange={(event) => {
                  setSelectedProject(event.target.value);
                }}
              />

              <Select
                label="Month"
                name="month"
                variant="filter"
                options={[
                  { value: "", label: "Select Month" },
                  ...monthOptions,
                ]}
                value={selectedMonth}
                onChange={(event) => {
                  setSelectedMonth(event.target.value);
                }}
              />

              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx"
                  className="hidden"
                  onChange={handleFileChange}
                />
                {importSummary ? (
                  <div className="rounded-3xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                    <div className="flex flex-wrap gap-3">
                      <span className="font-semibold">Import summary:</span>
                      <span>Created: {importSummary.created}</span>
                      <span>Updated: {importSummary.updated}</span>
                      <span>Unchanged: {importSummary.unchanged}</span>
                    </div>
                    {importSummary.errors.length > 0 ? (
                      <div className="mt-2 text-rose-600">
                        {importSummary.errors.slice(0, 3).join(" ")}
                        {importSummary.errors.length > 3
                          ? " More errors occurred."
                          : ""}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {!hideDefaultControls ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      variant="secondary"
                      onClick={handleImportClick}
                      type="button"
                    >
                      Import
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={handleDownloadEmployees}
                      type="button"
                    >
                      Export
                    </Button>
                    <Button onClick={goToAddEmployee}>+ Add Employee</Button>
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">
                    Employee &gt;{" "}
                    {mode === "create" ? "Add Employee" : "Edit Employee"}
                  </p>
                  <h2 className="mt-2 text-xl font-semibold text-slate-900">
                    {mode === "create" ? "Add Employee" : "Edit Employee"}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    {mode === "create"
                      ? "Fill out the form below to add a new employee."
                      : "Edit the employee details and save your changes."}
                  </p>
                </div>
                <Button variant="secondary" onClick={closeForm} type="button">
                  Back to list
                </Button>
              </div>
            </div>
          )}
        </div>

        {assignmentFilterError ? (
          <p
            role="alert"
            className="border-b border-rose-200 bg-rose-50 px-5 py-3 text-sm text-rose-700"
          >
            {assignmentFilterError}
          </p>
        ) : null}

        <div
          ref={tableScrollRef}
          onScroll={handleTableScroll}
          className={`rounded-b-lg ${
            filteredUsers.length === 0 ? "overflow-hidden" : "overflow-auto"
          }`}
          style={{ height: `${tableViewportHeight}px` }}
        >
          
            <div className="sticky top-0 z-20 grid grid-cols-[1fr_2fr_1.5fr_1.5fr_1fr_1.8fr] items-center border-b border-slate-200 bg-slate-50 px-4 py-5 text-left text-sm font-semibold">
              <div>ID</div>
              <div>Name</div>
              <div>Mobile Number</div>
              <div>Client</div>
              <div>Role</div>
              <div>Actions</div>
            </div>

            {filteredUsers.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-slate-500">
                No users match your search query.
              </div>
            ) : (
              <div
                // className="relative"
                // style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
              >
                {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                  const user = filteredUsers[virtualRow.index];
                  const assignment = assignments.find(
                    (item) =>
                      item.status === "ACTIVE" &&
                      (!selectedClient ||
                        item.client.id === selectedClient) &&
                      (!selectedProject ||
                        item.project.id === selectedProject) &&
                      item.employees.some(
                        ({ employee }) => employee.id === user.id,
                      ),
                  );

                  return (
                    <div
                      key={user.id}
                      className="w-full px-0 hover:bg-slate-50"

                      // className="absolute left-0 w-full px-0 hover:bg-slate-50"
                      // style={{
                      //   top: 0,
                      //   height: `${virtualRow.size}px`,
                      //   transform: `translateY(${virtualRow.start}px)`,
                      // }}
                    >
                      <div className="grid h-full grid-cols-[1fr_2fr_1.5fr_1.5fr_1fr_1.8fr] items-center border-b border-slate-200 px-4 py-3 text-sm">
                        <div className="pr-3 text-slate-600">
                          {user.employeeCode}
                        </div>
                        <div className="pr-3">
                          <Link
                            href={`/dashboard/super-admin/employees/${user.id}`}
                            className="font-medium text-slate-900 hover:text-sky-600"
                          >
                            {user.name}
                          </Link>
                        </div>
                        <div className="pr-3 text-slate-600">
                          {user.mobileNumber ?? "—"}
                        </div>
                        <div className="pr-3 text-slate-600">
                          {assignment?.client.name ??
                            user.organizationName ??
                            "—"}
                        </div>
                        <div>
                          <RoleBadge role={user.role} />
                        </div>
                        <div>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => openEditForm(user)}
                            >
                              Edit
                            </Button>
                            <Button
                              variant="danger"
                              size="sm"
                              disabled={user.id === currentUserId}
                              onClick={() => handleDelete(user.id)}
                            >
                              Delete
                            </Button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          
        </div>
      </div>
    </div>
  );
});
