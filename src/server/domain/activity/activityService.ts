import { writeAuditLog } from "../../platform/audit";
import type { Actor } from "../../platform/auth";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError } from "../../platform/errors";
import {
  decodePageCursor,
  encodePageCursor,
  type ActivityListQuery,
  type CommentBodyInput,
} from "./activitySchemas";

type AnyDb = DbClient | TargetPrismaClient;

const DEFAULT_LIMIT = 50;

type ActivityRow = {
  readonly id: string;
  readonly actor_id: string | null;
  readonly entity_type: string;
  readonly entity_id: string;
  readonly summary: string;
  readonly visibility: unknown;
  readonly created_at: Date;
};

export type ActivityDto = {
  readonly id: string;
  readonly summary: string;
  readonly entityType: string;
  readonly entityId: string;
  readonly createdAt: string;
};

export type ActivityPage = {
  readonly data: ActivityDto[];
  readonly meta: {
    readonly hasMore: boolean;
    readonly nextCursor?: string;
  };
};

type Visibility = {
  readonly scope?: unknown;
  readonly roles?: unknown;
  readonly userIds?: unknown;
  readonly projectIds?: unknown;
  readonly teamIds?: unknown;
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

function parseVisibility(value: unknown): Visibility {
  return isPlainRecord(value) ? (value as Visibility) : {};
}

async function loadScopeContext(db: AnyDb, actor: Actor) {
  const placements = await db.placement.findMany({
    where: {
      org_id: actor.orgId,
      voided_at: null,
      OR: [{ employee_id: actor.id }, { supervisor_id: actor.id }],
    },
    select: { project_id: true, employee_id: true, supervisor_id: true },
  });
  const accessibleProjectIds = new Set<string>();
  const supervisedEmployeeIds = new Set<string>();
  for (const placement of placements) {
    accessibleProjectIds.add(placement.project_id);
    if (placement.supervisor_id === actor.id) {
      supervisedEmployeeIds.add(placement.employee_id);
    }
  }
  const teamIds = new Set(
    actor.scopes
      .filter((scope) => scope.type === "TEAM" && scope.id !== null)
      .map((scope) => scope.id as string),
  );
  return { accessibleProjectIds, supervisedEmployeeIds, teamIds };
}

type ScopeContext = Awaited<ReturnType<typeof loadScopeContext>>;

function intersects(values: readonly string[], set: ReadonlySet<string>) {
  return values.some((value) => set.has(value));
}

function canSeeActivity(
  actor: Actor,
  row: { readonly actor_id: string | null; readonly visibility: unknown },
  scope: ScopeContext,
): boolean {
  if (actor.role === "SUPER_ADMIN" || actor.role === "ADMIN") {
    return true;
  }
  if (row.actor_id === actor.id) {
    return true;
  }

  const visibility = parseVisibility(row.visibility);
  const roles = stringArray(visibility.roles);
  if (roles.length > 0 && !roles.includes(actor.role)) {
    return false;
  }
  // Viewers are org-wide read-only. Their only additional restriction is the
  // explicit role list checked above.
  if (actor.role === "VIEWER") {
    return true;
  }

  const scopeName =
    typeof visibility.scope === "string" ? visibility.scope : "ORG";
  const projectIds = stringArray(visibility.projectIds);
  const userIds = stringArray(visibility.userIds);
  const teamIds = stringArray(visibility.teamIds);

  if (scopeName === "ORG") {
    return true;
  }
  if (scopeName === "PROJECT") {
    return intersects(projectIds, scope.accessibleProjectIds);
  }
  if (scopeName === "SELF") {
    return userIds.includes(actor.id);
  }
  if (scopeName === "TEAM") {
    return (
      userIds.includes(actor.id) ||
      userIds.some((id) => scope.supervisedEmployeeIds.has(id)) ||
      intersects(projectIds, scope.accessibleProjectIds) ||
      intersects(teamIds, scope.teamIds)
    );
  }
  return false;
}

function toActivityDto(row: ActivityRow): ActivityDto {
  return {
    id: row.id,
    summary: row.summary,
    entityType: row.entity_type,
    entityId: row.entity_id,
    createdAt: row.created_at.toISOString(),
  };
}

export async function listActivity(
  db: AnyDb,
  actor: Actor,
  query: ActivityListQuery,
): Promise<ActivityPage> {
  const limit = query.limit ?? DEFAULT_LIMIT;
  const cursor = query.cursor ? decodePageCursor(query.cursor) : null;
  const cursorTime = cursor ? new Date(cursor.c) : null;
  const scope = await loadScopeContext(db, actor);

  const rows = await db.activity_event.findMany({
    where: { org_id: actor.orgId },
    orderBy: [{ created_at: "desc" }, { id: "desc" }],
  });

  const visible = rows.filter(
    (row) =>
      canSeeActivity(
        actor,
        { actor_id: row.actor_id, visibility: row.visibility },
        scope,
      ) &&
      (!cursor ||
        !cursorTime ||
        row.created_at.getTime() < cursorTime.getTime() ||
        (row.created_at.getTime() === cursorTime.getTime() &&
          row.id < cursor.i)),
  );

  const hasMore = visible.length > limit;
  const page = visible.slice(0, limit);
  const last = page[page.length - 1];
  return {
    data: page.map(toActivityDto),
    meta: {
      hasMore,
      ...(hasMore && last
        ? {
            nextCursor: encodePageCursor({
              c: last.created_at.toISOString(),
              i: last.id,
            }),
          }
        : {}),
    },
  };
}

export async function commentActivity(
  tx: DbClient,
  actor: Actor,
  activityId: string,
  input: CommentBodyInput,
  context: { readonly requestId: string },
): Promise<{ readonly ok: true }> {
  const row = await tx.activity_event.findFirst({
    where: { id: activityId, org_id: actor.orgId },
    select: { id: true, actor_id: true, visibility: true },
  });
  if (!row) {
    throw new DomainError("NOT_FOUND", "Activity was not found.");
  }
  const scope = await loadScopeContext(tx, actor);
  if (!canSeeActivity(actor, row, scope)) {
    throw new DomainError("NOT_FOUND", "Activity was not found.");
  }
  await tx.activity_comment.create({
    data: {
      activity_id: row.id,
      author_id: actor.id,
      body: input.body.trim(),
    },
  });
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "activity.comment",
    entityType: "activity_event",
    entityId: row.id,
    result: "ALLOW",
    metadata: {},
    requestId: context.requestId,
  });
  return { ok: true };
}
