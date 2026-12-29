import { createHash, randomUUID } from "node:crypto";

import type { Prisma } from "../../../generated/prisma-target/client";
import { ROLES, type Actor, type SessionIdentity } from "../../platform/auth";
import { writeAuditLog } from "../../platform/audit";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError } from "../../platform/errors";
import { enqueueOutboxEvent } from "../../platform/outbox";
import { istToday, istWorkDate } from "../policy/rules";
import { enforceRateLimit } from "./rateLimit";
import type {
  ChangePasswordInput,
  ForgotPasswordInput,
  LoginInput,
  PreferencesInput,
  RefreshInput,
  ResetPasswordInput,
} from "./schemas";
import {
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  PASSWORD_RESET_TTL_MS,
  refreshTokenExpiresAt,
  REFRESH_GRACE_WINDOW_MS,
  signAccessToken,
  accessTokenTtlSeconds,
  verifyAccessToken,
  verifyPassword,
} from "./tokens";

const ROLE_SET: ReadonlySet<string> = new Set(ROLES);

const LOGIN_LIMIT = 5;
const LOGIN_WINDOW_MS = 15 * 60_000;
const REFRESH_LIMIT = 30;
const REFRESH_WINDOW_MS = 60_000;
const PASSWORD_LIMIT = 5;
const PASSWORD_WINDOW_MS = 15 * 60_000;

export type AuthRequestContext = {
  readonly requestId: string;
  readonly ip: string;
  readonly now?: Date;
};

export type Tokens = {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresIn: number;
};

export type OkResult = {
  readonly ok: true;
};

export type AppConfig = {
  readonly minVersionCode: number;
  readonly latestVersionCode: number;
};

export type MeDto = {
  readonly id: string;
  readonly fullName: string;
  readonly role: string;
  readonly orgName: string;
  readonly bankLast4?: string;
  readonly idLast4?: string;
  readonly mobile?: string;
};

export type PreferencesDto = {
  readonly locale: string;
  readonly notificationPrefs: Record<string, unknown>;
};

type UserIdentityRow = {
  readonly id: string;
  readonly org_id: string;
  readonly role: string;
  readonly full_name: string;
  readonly email: string | null;
  readonly mobile: string | null;
  readonly password_hash: string | null;
  readonly status: string;
  readonly exited_on: Date | null;
};

type EligibilityRow = {
  readonly role: string;
  readonly status: string;
  readonly exited_on: Date | null;
};

function isEligibleUser(user: EligibilityRow, now: Date): boolean {
  if (user.status !== "ACTIVE") {
    return false;
  }
  if (user.exited_on && istWorkDate(user.exited_on) < istToday(now)) {
    return false;
  }
  return ROLE_SET.has(user.role);
}

function normalizeIdentifier(identifier: string): string {
  const trimmed = identifier.trim();
  if (trimmed.includes("@")) {
    return trimmed.toLowerCase();
  }
  return trimmed.replace(/[^\d+]/g, "");
}

function rateKeyFor(parts: readonly (string | null | undefined)[]): string {
  return createHash("sha256")
    .update(parts.map((part) => part ?? "").join("\u0000"))
    .digest("hex");
}

async function findUsersByIdentifier(
  db: DbClient | TargetPrismaClient,
  identifier: string,
): Promise<UserIdentityRow[]> {
  const trimmed = identifier.trim();
  const normalized = normalizeIdentifier(identifier);
  const conditions: Prisma.user_accountWhereInput[] = [];
  if (trimmed.length > 0) {
    conditions.push({ email: { equals: trimmed, mode: "insensitive" } });
  }
  if (normalized.length > 0) {
    conditions.push({ mobile: { equals: normalized } });
    if (trimmed !== normalized) {
      conditions.push({ mobile: { equals: trimmed } });
    }
  }
  if (conditions.length === 0) {
    return [];
  }
  const client = db as TargetPrismaClient;
  return client.user_account.findMany({
    where: { OR: conditions },
    select: {
      id: true,
      org_id: true,
      role: true,
      full_name: true,
      email: true,
      mobile: true,
      password_hash: true,
      status: true,
      exited_on: true,
    },
    take: 10,
  });
}

function eventMetadata(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
    return {};
  }
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

export async function resolveRequestSession(
  prisma: TargetPrismaClient,
  request: Request,
  now: Date = new Date(),
): Promise<SessionIdentity | null> {
  const authorization = request.headers.get("authorization");
  if (!authorization) {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
  if (!match?.[1]) {
    return null;
  }
  const claims = verifyAccessToken(match[1].trim(), now);
  if (!claims) {
    return null;
  }
  const session = await prisma.device_session.findUnique({
    where: { id: claims.sessionId },
    select: {
      id: true,
      user_id: true,
      revoked_at: true,
      expires_at: true,
    },
  });
  if (!session) {
    return null;
  }
  if (session.revoked_at !== null) {
    return null;
  }
  if (session.expires_at.getTime() <= now.getTime()) {
    return null;
  }
  if (session.user_id !== claims.userId) {
    return null;
  }
  return { userId: session.user_id, sessionId: session.id };
}

export async function login(
  prisma: TargetPrismaClient,
  input: LoginInput,
  context: AuthRequestContext,
): Promise<Tokens> {
  const now = context.now ?? new Date();
  const rateKey = rateKeyFor([normalizeIdentifier(input.identifier), context.ip]);
  await enforceRateLimit(prisma, {
    action: "auth.login",
    rateKey,
    limit: LOGIN_LIMIT,
    windowMs: LOGIN_WINDOW_MS,
    now,
    requestId: context.requestId,
  });

  const users = await findUsersByIdentifier(prisma, input.identifier);
  const eligible = users.find(
    (user) => user.password_hash !== null && isEligibleUser(user, now),
  );
  const passwordValid =
    eligible?.password_hash !== null && eligible?.password_hash !== undefined
      ? await verifyPassword(input.password, eligible.password_hash)
      : false;

  if (!eligible || !passwordValid) {
    await writeAuditLog(prisma, {
      orgId: eligible?.org_id ?? null,
      actorId: eligible?.id ?? null,
      action: "auth.login",
      entityType: "user_account",
      entityId: eligible?.id ?? null,
      result: "DENY",
      metadata: { rateKey, reason: "invalid_credentials" },
      requestId: context.requestId,
    });
    throw new DomainError("UNAUTHENTICATED", "Invalid credentials.");
  }

  const refreshToken = generateOpaqueToken();
  const refreshHash = hashOpaqueToken(refreshToken);
  const familyId = randomUUID();
  const session = await prisma.$transaction(async (tx) => {
    const created = await tx.device_session.create({
      data: {
        user_id: eligible.id,
        device_id: input.deviceId,
        device_name: input.deviceName ?? null,
        shared_device: input.sharedDevice,
        family_id: familyId,
        refresh_hash: refreshHash,
        expires_at: refreshTokenExpiresAt(now),
      },
    });
    await writeAuditLog(tx, {
      orgId: eligible.org_id,
      actorId: eligible.id,
      action: "auth.login",
      entityType: "device_session",
      entityId: created.id,
      result: "ALLOW",
      metadata: {
        deviceId: input.deviceId,
        refreshHash,
        familyId,
        sessionId: created.id,
      },
      requestId: context.requestId,
    });
    return created;
  });

  const accessToken = signAccessToken(
    { userId: eligible.id, sessionId: session.id },
    now,
  );
  return {
    accessToken,
    refreshToken,
    expiresIn: accessTokenTtlSeconds(),
  };
}

type RefreshOutcome =
  | {
      readonly ok: true;
      readonly userId: string;
      readonly sessionId: string;
      readonly refreshToken: string;
    }
  | { readonly ok: false };

async function revokeFamily(
  tx: DbClient,
  familyId: string,
  now: Date,
): Promise<void> {
  await tx.device_session.updateMany({
    where: { family_id: familyId, revoked_at: null },
    data: { revoked_at: now },
  });
}

export async function refresh(
  prisma: TargetPrismaClient,
  input: RefreshInput,
  context: AuthRequestContext,
): Promise<Tokens> {
  const now = context.now ?? new Date();
  const rateKey = rateKeyFor([input.deviceId, context.ip]);
  await enforceRateLimit(prisma, {
    action: "auth.refresh",
    rateKey,
    limit: REFRESH_LIMIT,
    windowMs: REFRESH_WINDOW_MS,
    now,
    requestId: context.requestId,
  });

  const presentedHash = hashOpaqueToken(input.refreshToken);
  const outcome = await prisma.$transaction(async (tx): Promise<RefreshOutcome> => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id
      FROM device_session
      WHERE refresh_hash = ${presentedHash}
         OR previous_refresh_hash = ${presentedHash}
      FOR UPDATE
    `;
    const lockedId = locked[0]?.id;
    const session = lockedId
      ? await tx.device_session.findUnique({ where: { id: lockedId } })
      : null;

    if (!session) {
      const historyRows = await tx.$queryRaw<
        { metadata: unknown; org_id: string | null; actor_id: string | null }[]
      >`
        SELECT metadata, org_id, actor_id
        FROM security_audit_log
        WHERE action IN ('auth.login', 'auth.refresh')
          AND metadata->>'refreshHash' = ${presentedHash}
        ORDER BY created_at DESC
        LIMIT 1
      `;
      const history = historyRows[0];
      const historyMeta = history ? eventMetadata(history.metadata) : null;
      const familyId =
        typeof historyMeta?.familyId === "string" ? historyMeta.familyId : null;
      if (familyId) {
        const familySessions = await tx.device_session.findMany({
          where: { family_id: familyId },
          select: { id: true, user_id: true },
          take: 1,
        });
        const familySession = familySessions[0];
        const userId = familySession?.user_id ?? history?.actor_id ?? null;
        const user = userId
          ? await tx.user_account.findUnique({
              where: { id: userId },
              select: { org_id: true },
            })
          : null;
        await revokeFamily(tx, familyId, now);
        await writeAuditLog(tx, {
          orgId: user?.org_id ?? history?.org_id ?? null,
          actorId: userId,
          action: "auth.refresh",
          entityType: "device_session",
          entityId: familySession?.id ?? null,
          result: "DENY",
          metadata: { rateKey, reason: "refresh_reuse" },
          requestId: context.requestId,
        });
        return { ok: false };
      }
      await writeAuditLog(tx, {
        orgId: history?.org_id ?? null,
        actorId: history?.actor_id ?? null,
        action: "auth.refresh",
        result: "DENY",
        metadata: { rateKey, reason: "invalid_token" },
        requestId: context.requestId,
      });
      return { ok: false };
    }

    const user = await tx.user_account.findUnique({
      where: { id: session.user_id },
      select: {
        id: true,
        org_id: true,
        role: true,
        status: true,
        exited_on: true,
      },
    });

    if (!user || !isEligibleUser(user, now)) {
      await revokeFamily(tx, session.family_id, now);
      await writeAuditLog(tx, {
        orgId: user?.org_id ?? null,
        actorId: session.user_id,
        action: "auth.refresh",
        entityType: "device_session",
        entityId: session.id,
        result: "DENY",
        metadata: { rateKey, reason: "account_inactive" },
        requestId: context.requestId,
      });
      return { ok: false };
    }

    if (session.revoked_at !== null || session.expires_at.getTime() <= now.getTime()) {
      await writeAuditLog(tx, {
        orgId: user.org_id,
        actorId: session.user_id,
        action: "auth.refresh",
        entityType: "device_session",
        entityId: session.id,
        result: "DENY",
        metadata: {
          rateKey,
          reason: session.revoked_at !== null ? "revoked" : "expired",
        },
        requestId: context.requestId,
      });
      return { ok: false };
    }

    if (session.device_id !== input.deviceId) {
      await writeAuditLog(tx, {
        orgId: user.org_id,
        actorId: session.user_id,
        action: "auth.refresh",
        entityType: "device_session",
        entityId: session.id,
        result: "DENY",
        metadata: { rateKey, reason: "device_mismatch" },
        requestId: context.requestId,
      });
      return { ok: false };
    }

    const isCurrent = session.refresh_hash === presentedHash;
    const isPrevious = session.previous_refresh_hash === presentedHash;
    if (!isCurrent && !isPrevious) {
      await revokeFamily(tx, session.family_id, now);
      await writeAuditLog(tx, {
        orgId: user.org_id,
        actorId: session.user_id,
        action: "auth.refresh",
        entityType: "device_session",
        entityId: session.id,
        result: "DENY",
        metadata: { rateKey, reason: "refresh_reuse" },
        requestId: context.requestId,
      });
      return { ok: false };
    }

    const rotatedAt = session.rotated_at;
    const withinGrace =
      isPrevious &&
      rotatedAt !== null &&
      now.getTime() >= rotatedAt.getTime() &&
      now.getTime() - rotatedAt.getTime() <= REFRESH_GRACE_WINDOW_MS;

    if (isPrevious && !withinGrace) {
      await revokeFamily(tx, session.family_id, now);
      await writeAuditLog(tx, {
        orgId: user.org_id,
        actorId: session.user_id,
        action: "auth.refresh",
        entityType: "device_session",
        entityId: session.id,
        result: "DENY",
        metadata: { rateKey, reason: "refresh_reuse" },
        requestId: context.requestId,
      });
      return { ok: false };
    }

    const newRefreshToken = generateOpaqueToken();
    const newHash = hashOpaqueToken(newRefreshToken);
    await tx.device_session.update({
      where: { id: session.id },
      data: {
        previous_refresh_hash: withinGrace ? null : presentedHash,
        refresh_hash: newHash,
        rotated_at: now,
        expires_at: refreshTokenExpiresAt(now),
        last_used_at: now,
      },
    });
    await writeAuditLog(tx, {
      orgId: user.org_id,
      actorId: session.user_id,
      action: "auth.refresh",
      entityType: "device_session",
      entityId: session.id,
      result: "ALLOW",
      metadata: {
        refreshHash: newHash,
        familyId: session.family_id,
        sessionId: session.id,
        graceRecovered: withinGrace,
      },
      requestId: context.requestId,
    });
    return {
      ok: true,
      userId: session.user_id,
      sessionId: session.id,
      refreshToken: newRefreshToken,
    };
  });

  if (!outcome.ok) {
    throw new DomainError("UNAUTHENTICATED", "Invalid refresh token.");
  }
  const accessToken = signAccessToken(
    { userId: outcome.userId, sessionId: outcome.sessionId },
    now,
  );
  return {
    accessToken,
    refreshToken: outcome.refreshToken,
    expiresIn: accessTokenTtlSeconds(),
  };
}

export async function logout(
  prisma: TargetPrismaClient,
  actor: Actor,
  sessionId: string | null,
  context: AuthRequestContext,
): Promise<OkResult> {
  const now = context.now ?? new Date();
  await prisma.$transaction(async (tx) => {
    if (sessionId) {
      const session = await tx.device_session.findUnique({
        where: { id: sessionId },
        select: { id: true, family_id: true, user_id: true },
      });
      if (session && session.user_id === actor.id) {
        const familySessions = await tx.device_session.findMany({
          where: { family_id: session.family_id },
          select: { id: true },
        });
        await tx.push_token.deleteMany({
          where: {
            session_id: { in: familySessions.map((row) => row.id) },
          },
        });
        await revokeFamily(tx, session.family_id, now);
      }
    }
    await writeAuditLog(tx, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "auth.logout",
      entityType: "device_session",
      entityId: sessionId,
      result: "ALLOW",
      metadata: {},
      requestId: context.requestId,
    });
  });
  return { ok: true };
}

export async function forgotPassword(
  prisma: TargetPrismaClient,
  input: ForgotPasswordInput,
  context: AuthRequestContext,
): Promise<OkResult> {
  const now = context.now ?? new Date();
  const rateKey = rateKeyFor([normalizeIdentifier(input.identifier), context.ip]);
  await enforceRateLimit(prisma, {
    action: "auth.password.forgot",
    rateKey,
    limit: PASSWORD_LIMIT,
    windowMs: PASSWORD_WINDOW_MS,
    countAll: true,
    now,
    requestId: context.requestId,
  });

  const users = await findUsersByIdentifier(prisma, input.identifier);
  const user = users.find((candidate) => isEligibleUser(candidate, now));
  const resetToken = generateOpaqueToken();
  const tokenHash = hashOpaqueToken(resetToken);
  const expiresAt = new Date(now.getTime() + PASSWORD_RESET_TTL_MS);

  await prisma.$transaction(async (tx) => {
    if (user) {
      await tx.password_reset_token.create({
        data: {
          token_hash: tokenHash,
          user_id: user.id,
          expires_at: expiresAt,
        },
      });
      await enqueueOutboxEvent(tx, {
        orgId: user.org_id,
        eventType: "auth.password_reset.requested",
        aggregateId: user.id,
        payload: {
          userId: user.id,
          token: resetToken,
          expiresAt: expiresAt.toISOString(),
        },
      });
    }
    await writeAuditLog(tx, {
      orgId: user?.org_id ?? null,
      actorId: user?.id ?? null,
      action: "auth.password.forgot",
      entityType: "user_account",
      entityId: user?.id ?? null,
      result: "ALLOW",
      metadata: { rateKey, tokenIssued: Boolean(user) },
      requestId: context.requestId,
    });
  });

  return { ok: true };
}

export async function resetPassword(
  prisma: TargetPrismaClient,
  input: ResetPasswordInput,
  context: AuthRequestContext,
): Promise<OkResult> {
  const now = context.now ?? new Date();
  const rateKey = rateKeyFor([context.ip]);
  await enforceRateLimit(prisma, {
    action: "auth.password.reset",
    rateKey,
    limit: PASSWORD_LIMIT,
    windowMs: PASSWORD_WINDOW_MS,
    now,
    requestId: context.requestId,
  });

  const tokenHash = hashOpaqueToken(input.token);
  const outcome = await prisma.$transaction(async (tx) => {
    const record = await tx.password_reset_token.findUnique({
      where: { token_hash: tokenHash },
      include: {
        user_account: {
          select: { id: true, org_id: true, role: true, status: true, exited_on: true },
        },
      },
    });
    const valid =
      record !== null &&
      record.used_at === null &&
      record.expires_at.getTime() > now.getTime() &&
      isEligibleUser(record.user_account, now);
    if (!valid) {
      await writeAuditLog(tx, {
        orgId: record?.user_account.org_id ?? null,
        actorId: record?.user_id ?? null,
        action: "auth.password.reset",
        entityType: "password_reset_token",
        result: "DENY",
        metadata: { rateKey, reason: "invalid_token" },
        requestId: context.requestId,
      });
      return { ok: false as const };
    }

    const newPasswordHash = await hashPassword(input.newPassword);
    await tx.user_account.update({
      where: { id: record.user_id },
      data: { password_hash: newPasswordHash, version: { increment: 1 } },
    });
    await tx.password_reset_token.update({
      where: { token_hash: tokenHash },
      data: { used_at: now },
    });
    await tx.device_session.updateMany({
      where: { user_id: record.user_id, revoked_at: null },
      data: { revoked_at: now },
    });
    await writeAuditLog(tx, {
      orgId: record.user_account.org_id,
      actorId: record.user_id,
      action: "auth.password.reset",
      entityType: "password_reset_token",
      result: "ALLOW",
      metadata: { rateKey },
      requestId: context.requestId,
    });
    return { ok: true as const };
  });

  if (!outcome.ok) {
    throw new DomainError("VALIDATION_FAILED", "Invalid or expired reset token.", {
      fields: [
        {
          path: "token",
          code: "INVALID",
          message: "Invalid or expired reset token.",
        },
      ],
    });
  }
  return { ok: true };
}

export async function changePassword(
  prisma: TargetPrismaClient,
  actor: Actor,
  sessionId: string | null,
  input: ChangePasswordInput,
  context: AuthRequestContext,
): Promise<OkResult> {
  const now = context.now ?? new Date();
  const user = await prisma.user_account.findUnique({
    where: { id: actor.id },
    select: {
      id: true,
      org_id: true,
      role: true,
      status: true,
      exited_on: true,
      password_hash: true,
    },
  });
  const currentValid =
    user?.password_hash !== null &&
    user?.password_hash !== undefined &&
    isEligibleUser(user, now)
      ? await verifyPassword(input.currentPassword, user.password_hash)
      : false;
  if (!currentValid) {
    await writeAuditLog(prisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "auth.password.change",
      result: "DENY",
      metadata: { reason: "current_password_invalid" },
      requestId: context.requestId,
    });
    throw new DomainError("VALIDATION_FAILED", "Current password is incorrect.", {
      fields: [
        {
          path: "currentPassword",
          code: "INVALID",
          message: "Current password is incorrect.",
        },
      ],
    });
  }

  const newPasswordHash = await hashPassword(input.newPassword);
  await prisma.$transaction(async (tx) => {
    await tx.user_account.update({
      where: { id: actor.id },
      data: { password_hash: newPasswordHash, version: { increment: 1 } },
    });
    await tx.device_session.updateMany({
      where: {
        user_id: actor.id,
        revoked_at: null,
        ...(sessionId ? { id: { not: sessionId } } : {}),
      },
      data: { revoked_at: now },
    });
    await writeAuditLog(tx, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "auth.password.change",
      result: "ALLOW",
      metadata: {},
      requestId: context.requestId,
    });
  });
  return { ok: true };
}

export async function getMe(
  db: DbClient | TargetPrismaClient,
  actor: Actor,
): Promise<MeDto> {
  const client = db as TargetPrismaClient;
  const user = await client.user_account.findUnique({
    where: { id: actor.id },
    select: {
      id: true,
      full_name: true,
      role: true,
      org_id: true,
      mobile: true,
      bank_last4: true,
      id_last4: true,
    },
  });
  if (!user) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  const organization = await client.organization.findUnique({
    where: { id: user.org_id },
    select: { name: true },
  });
  return {
    id: user.id,
    fullName: user.full_name,
    role: user.role,
    orgName: organization?.name ?? "",
    ...(user.bank_last4 !== null ? { bankLast4: user.bank_last4 } : {}),
    ...(user.id_last4 !== null ? { idLast4: user.id_last4 } : {}),
    ...(user.mobile !== null ? { mobile: user.mobile } : {}),
  };
}

export async function updatePreferences(
  db: DbClient,
  actor: Actor,
  input: PreferencesInput,
  context: { readonly requestId: string },
): Promise<PreferencesDto> {
  const update: Prisma.user_preferenceUpdateInput = {};
  if (input.locale !== undefined) {
    update.locale = input.locale;
  }
  if (input.notificationPrefs !== undefined) {
    update.notification_prefs = input.notificationPrefs as Prisma.InputJsonValue;
  }
  const preference = await db.user_preference.upsert({
    where: { user_id: actor.id },
    create: {
      user_id: actor.id,
      locale: input.locale ?? "en",
      notification_prefs: (input.notificationPrefs ?? {}) as Prisma.InputJsonValue,
    },
    update,
  });
  await writeAuditLog(db, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "me.preferences.update",
    entityType: "user_preference",
    entityId: actor.id,
    result: "ALLOW",
    metadata: {},
    requestId: context.requestId,
  });
  const notificationPrefs = preference.notification_prefs;
  const prefsObject =
    notificationPrefs !== null &&
    typeof notificationPrefs === "object" &&
    !Array.isArray(notificationPrefs)
      ? (notificationPrefs as Record<string, unknown>)
      : {};
  return { locale: preference.locale, notificationPrefs: prefsObject };
}

function positiveIntegerEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw || !/^\d+$/.test(raw.trim())) {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) {
    return fallback;
  }
  return value;
}

export function getAppConfig(): AppConfig {
  const minVersionCode = positiveIntegerEnv("MOBILE_MIN_VERSION_CODE", 1);
  const configuredLatest = positiveIntegerEnv(
    "MOBILE_LATEST_VERSION_CODE",
    minVersionCode,
  );
  return {
    minVersionCode,
    latestVersionCode: Math.max(minVersionCode, configuredLatest),
  };
}
