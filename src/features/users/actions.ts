"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { requireSuperAdmin } from "@/lib/auth/guards";
import {
  createUserSchema,
  deleteUserSchema,
  updateUserSchema,
  ActionResult,
  UserListItem,
} from "@/features/users/schemas";
import {
  createUser,
  deleteUser,
  listUsers,
  updateUser,
} from "@/features/users/service";

const USERS_PATH = "/dashboard/super-admin";

function formatZodErrors(error: ZodError): Record<string, string[]> {
  return error.flatten().fieldErrors as Record<string, string[]>;
}

function handleActionError<T>(error: unknown): ActionResult<T> {
  if (error instanceof ZodError) {
    return {
      success: false,
      error: "Please fix the validation errors.",
      fieldErrors: formatZodErrors(error),
    };
  }

  if (error instanceof Error) {
    return { success: false, error: error.message };
  }

  return { success: false, error: "Something went wrong. Please try again." };
}

export async function getUsersAction(): Promise<ActionResult<UserListItem[]>> {
  try {
    await requireSuperAdmin();
    const users = await listUsers();
    return { success: true, data: users };
  } catch (error) {
    return handleActionError(error);
  }
}

export async function createUserAction(
  input: unknown,
): Promise<ActionResult<UserListItem>> {
  try {
    await requireSuperAdmin();
    const parsed = createUserSchema.parse(input);
    const user = await createUser(parsed);
    revalidatePath(USERS_PATH);
    revalidatePath("/dashboard/super-admin");
    return { success: true, data: user };
  } catch (error) {
    return handleActionError(error);
  }
}

export async function updateUserAction(
  input: unknown,
): Promise<ActionResult<UserListItem>> {
  try {
    const session = await requireSuperAdmin();
    const parsed = updateUserSchema.parse(input);

    if (parsed.id === session.user.id && parsed.role !== "SUPER_ADMIN") {
      return {
        success: false,
        error: "You cannot change your own role away from Super Admin.",
      };
    }

    const user = await updateUser(parsed);
    revalidatePath(USERS_PATH);
    revalidatePath("/dashboard/super-admin");
    return { success: true, data: user };
  } catch (error) {
    return handleActionError(error);
  }
}

export async function deleteUserAction(
  input: unknown,
): Promise<ActionResult> {
  try {
    const session = await requireSuperAdmin();
    const parsed = deleteUserSchema.parse(input);
    await deleteUser(parsed.id, session.user.id);
    revalidatePath(USERS_PATH);
    revalidatePath("/dashboard/super-admin");
    return { success: true };
  } catch (error) {
    return handleActionError(error);
  }
}
