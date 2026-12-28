"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { requireSuperAdmin } from "@/lib/auth/guards";
import {
  createEmployeeSchema,
  deleteEmployeeSchema,
  EmployeeAuditLogItem,
  EmployeeListItem,
  updateEmployeeSchema,
  ActionResult,
} from "./schemas";
import {
  createEmployee,
  deleteEmployee,
  listEmployeeAuditLogs,
  listEmployees,
  listOrganizations,
  updateEmployee,
} from "./service";

const EMPLOYEE_PATH = "/dashboard/super-admin/employees";

function formatZodErrors(error: ZodError): Record<string, string[]> {
  return error.flatten().fieldErrors as Record<string, string[]>;
}

function handleActionError<T>(error: unknown): ActionResult<T> {
  if (error instanceof ZodError) {
    const fieldErrors = formatZodErrors(error);
    const firstField = Object.keys(fieldErrors)[0];
    const firstMessage = firstField ? fieldErrors[firstField]?.[0] : null;
    const message = firstMessage
      ? `Please fix: ${firstMessage}`
      : "Please fix the validation errors.";

    return {
      success: false,
      error: message,
      fieldErrors,
    };
  }

  if (error instanceof Error) {
    return { success: false, error: error.message };
  }

  return { success: false, error: "Something went wrong. Please try again." };
}

export async function getEmployeesAction(): Promise<ActionResult<EmployeeListItem[]>> {
  try {
    await requireSuperAdmin();
    const { employees } = await listEmployees({ role: "SUPER_ADMIN" });
    return { success: true, data: employees };
  } catch (error) {
    return handleActionError(error);
  }
}

export async function getOrganizationOptionsAction(): Promise<ActionResult<{ id: string; name: string }[]>> {
  try {
    await requireSuperAdmin();
    const organizations = await listOrganizations();
    return { success: true, data: organizations };
  } catch (error) {
    return handleActionError(error);
  }
}

export async function getEmployeeAuditLogAction(): Promise<ActionResult<EmployeeAuditLogItem[]>> {
  try {
    await requireSuperAdmin();
    const logs = await listEmployeeAuditLogs();
    return { success: true, data: logs };
  } catch (error) {
    return handleActionError(error);
  }
}

export async function createEmployeeAction(input: unknown): Promise<ActionResult<EmployeeListItem>> {
  try {
    const session = await requireSuperAdmin();
    const parsed = createEmployeeSchema.parse(input);
    const employee = await createEmployee(parsed, session.user.id);
    revalidatePath(EMPLOYEE_PATH);
    return { success: true, data: employee };
  } catch (error) {
    return handleActionError(error);
  }
}

export async function updateEmployeeAction(input: unknown): Promise<ActionResult<EmployeeListItem>> {
  try {
    const session = await requireSuperAdmin();
    const parsed = updateEmployeeSchema.parse(input);
    const employee = await updateEmployee(parsed, session.user.id);
    revalidatePath(EMPLOYEE_PATH);
    return { success: true, data: employee };
  } catch (error) {
    return handleActionError(error);
  }
}

export async function deleteEmployeeAction(input: unknown): Promise<ActionResult> {
  try {
    const session = await requireSuperAdmin();
    const parsed = deleteEmployeeSchema.parse(input);
    await deleteEmployee(parsed.id, session.user.id);
    revalidatePath(EMPLOYEE_PATH);
    return { success: true };
  } catch (error) {
    return handleActionError(error);
  }
}
