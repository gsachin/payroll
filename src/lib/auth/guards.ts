import {  Role  } from "@/generated/prisma/enums";
import { auth } from "@/lib/auth";

export class AuthError extends Error {
  constructor(
    message: string,
    public code: "UNAUTHORIZED" | "FORBIDDEN" = "FORBIDDEN",
  ) {
    super(message);
    this.name = "AuthError";
  }
}

export async function requireAuth() {
  const session = await auth();
  if (!session?.user?.id) {
    throw new AuthError("You must be signed in.", "UNAUTHORIZED");
  }
  return session;
}

export async function requireRole(allowedRoles: Role[]) {
  const session = await requireAuth();
  if (!allowedRoles.includes(session.user.role)) {
    throw new AuthError("You do not have permission to perform this action.");
  }
  return session;
}

export async function requireSuperAdmin() {
  return requireRole(["SUPER_ADMIN"]);
}
