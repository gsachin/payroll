import type { PrismaClient } from "../../generated/prisma-target/client";
import { istToday, istWorkDate } from "../domain/policy/rules";
import { DomainError } from "./errors";

export const ROLES = [
  "SUPER_ADMIN",
  "ADMIN",
  "SUPERVISOR",
  "EMPLOYEE",
  "VIEWER",
] as const;

export type Role = (typeof ROLES)[number];

export const SCOPE_TYPES = ["ORG", "PROJECT", "TEAM", "SELF"] as const;

export type ScopeType = (typeof SCOPE_TYPES)[number];

export type ActorScope = {
  readonly type: ScopeType;
  readonly id: string | null;
};

export type Actor = {
  readonly id: string;
  readonly orgId: string;
  readonly role: Role;
  readonly status: "ACTIVE";
  readonly fullName: string;
  readonly scopes: readonly ActorScope[];
};

export type SessionIdentity = {
  readonly userId: string;
  readonly sessionId?: string;
};

export type SessionResolver = (
  request: Request,
) => Promise<SessionIdentity | null> | SessionIdentity | null;

const ROLE_SET: ReadonlySet<string> = new Set(ROLES);
const SCOPE_SET: ReadonlySet<string> = new Set(SCOPE_TYPES);

export function requireActor(actor: Actor | null): Actor {
  if (!actor) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  return actor;
}

type ScopeRow = {
  scope_type: string;
  scope_id: string | null;
};

export async function loadActor(
  prisma: PrismaClient,
  userId: string,
  now: Date = new Date(),
): Promise<Actor | null> {
  const user = await prisma.user_account.findUnique({
    where: { id: userId },
    select: {
      id: true,
      org_id: true,
      role: true,
      status: true,
      full_name: true,
      exited_on: true,
    },
  });
  if (!user) return null;
  if (user.status !== "ACTIVE") return null;
  if (user.exited_on && istWorkDate(user.exited_on) < istToday(now)) {
    return null;
  }
  if (!ROLE_SET.has(user.role)) return null;

  const scopeRows = await prisma.$queryRaw<ScopeRow[]>`
    SELECT scope_type, scope_id
    FROM user_scope
    WHERE user_id = ${userId}::uuid
  `;
  const scopes: ActorScope[] = [];
  for (const row of scopeRows) {
    if (!SCOPE_SET.has(row.scope_type)) continue;
    scopes.push({
      type: row.scope_type as ScopeType,
      id: row.scope_id,
    });
  }

  return {
    id: user.id,
    orgId: user.org_id,
    role: user.role as Role,
    status: "ACTIVE",
    fullName: user.full_name,
    scopes,
  };
}
