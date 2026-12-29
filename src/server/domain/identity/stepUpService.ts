import {
  createHash,
  createPublicKey,
  randomBytes,
  verify as cryptoVerify,
} from "node:crypto";

import type { Actor } from "../../platform/auth";
import { writeAuditLog } from "../../platform/audit";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError } from "../../platform/errors";
import {
  actionAllowsRole,
  capabilitiesFor,
  gatedActionsFor,
  isGatedAction,
  isStepUpOnlyAction,
  resolvePolicyVersion,
} from "./capabilities";
import type {
  ChallengeInput,
  DeviceKeyInput,
  PinInput,
  VerifyInput,
} from "./schemas";
import {
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  verifyPassword,
} from "./tokens";

const PIN_PATTERN = /^\d{4}$/;
const PIN_MAX_ATTEMPTS = 5;
const PIN_LOCK_MS = 15 * 60_000;
const CHALLENGE_TTL_MS = 2 * 60_000;
const GRANT_TTL_MS = 5 * 60_000;

export type StepUpContext = {
  readonly requestId: string;
  readonly now?: Date;
};

export type CapabilitiesDto = {
  readonly capabilities: string[];
  readonly gatedActions: string[];
  readonly policyVersion: string;
};

export type ChallengeDto = {
  readonly challengeId: string;
  readonly nonce: string;
  readonly expiresAt: string;
};

export type GrantDto = {
  readonly grant: string;
  readonly expiresAt: string;
};

type AuditDb = DbClient | TargetPrismaClient;

function requireSessionId(sessionId: string | null): string {
  if (!sessionId) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  return sessionId;
}

function resourceHash(resourceId: string | null | undefined): string {
  return createHash("sha256").update(resourceId ?? "").digest("hex");
}

function signaturePayload(
  challengeId: string,
  nonce: string,
  action: string,
  resourceId: string | null | undefined,
): Buffer {
  return Buffer.from(
    `${challengeId}.${nonce}.${action}.${resourceId ?? ""}`,
    "utf8",
  );
}

function validationError(
  pathName: string,
  code: string,
  message: string,
): DomainError {
  return new DomainError("VALIDATION_FAILED", message, {
    fields: [{ path: pathName, code, message }],
  });
}

function bytesForPrisma(value: Buffer): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(new ArrayBuffer(value.length));
  copy.set(value);
  return copy;
}

function parseSpkiPublicKey(publicKey: string): Uint8Array<ArrayBuffer> {
  try {
    const der = Buffer.from(publicKey, "base64");
    if (der.length === 0) {
      throw new Error("empty key");
    }
    createPublicKey({ key: der, format: "der", type: "spki" });
    return bytesForPrisma(der);
  } catch {
    throw validationError(
      "publicKey",
      "INVALID",
      "publicKey must be a base64 DER SPKI public key.",
    );
  }
}

export async function getCapabilities(
  db: DbClient | TargetPrismaClient,
  actor: Actor,
  now: Date = new Date(),
): Promise<CapabilitiesDto> {
  const policyVersion = await resolvePolicyVersion(db, actor.orgId, now);
  return {
    capabilities: capabilitiesFor(actor.role),
    gatedActions: gatedActionsFor(actor.role),
    policyVersion,
  };
}

export async function registerDeviceKey(
  prisma: TargetPrismaClient,
  actor: Actor,
  sessionId: string | null,
  input: DeviceKeyInput,
  context: StepUpContext,
): Promise<{ ok: true }> {
  const activeSessionId = requireSessionId(sessionId);
  const now = context.now ?? new Date();
  const publicKey = parseSpkiPublicKey(input.publicKey);

  await prisma.$transaction(async (tx) => {
    await tx.device_key.updateMany({
      where: { session_id: activeSessionId, revoked_at: null },
      data: { revoked_at: now },
    });
    const created = await tx.device_key.create({
      data: {
        session_id: activeSessionId,
        public_key: publicKey,
        algorithm: input.algorithm,
        created_at: now,
      },
    });
    await writeAuditLog(tx, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "stepUp.deviceKey.register",
      entityType: "device_key",
      entityId: created.id,
      result: "ALLOW",
      metadata: { algorithm: input.algorithm },
      requestId: context.requestId,
    });
  });

  return { ok: true };
}

export async function setPin(
  prisma: TargetPrismaClient,
  actor: Actor,
  input: PinInput,
  context: StepUpContext,
): Promise<{ ok: true }> {
  if (!PIN_PATTERN.test(input.pin)) {
    throw validationError(
      "pin",
      "INVALID",
      "PIN must be exactly 4 numeric digits.",
    );
  }

  const user = await prisma.user_account.findUnique({
    where: { id: actor.id },
    select: { password_hash: true },
  });
  const passwordValid =
    user?.password_hash !== null &&
    user?.password_hash !== undefined &&
    (await verifyPassword(input.password, user.password_hash));
  if (!passwordValid) {
    await writeAuditLog(prisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "stepUp.pin.set",
      result: "DENY",
      metadata: { reason: "reauth_failed" },
      requestId: context.requestId,
    });
    throw validationError(
      "password",
      "INVALID",
      "Password is incorrect.",
    );
  }

  const pinHash = await hashPassword(input.pin);
  await prisma.$transaction(async (tx) => {
    await tx.step_up_credential.upsert({
      where: { user_id: actor.id },
      create: {
        user_id: actor.id,
        pin_hash: pinHash,
        failed_attempts: 0,
        locked_until: null,
      },
      update: {
        pin_hash: pinHash,
        failed_attempts: 0,
        locked_until: null,
      },
    });
    await writeAuditLog(tx, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "stepUp.pin.set",
      entityType: "step_up_credential",
      entityId: actor.id,
      result: "ALLOW",
      metadata: {},
      requestId: context.requestId,
    });
  });

  return { ok: true };
}

export async function stepUpChallenge(
  prisma: TargetPrismaClient,
  actor: Actor,
  sessionId: string | null,
  input: ChallengeInput,
  context: StepUpContext,
): Promise<ChallengeDto> {
  const activeSessionId = requireSessionId(sessionId);
  const now = context.now ?? new Date();

  if (!isGatedAction(input.action) && !isStepUpOnlyAction(input.action)) {
    throw validationError("action", "INVALID", "Unknown gated action.");
  }
  if (!actionAllowsRole(input.action, actor.role)) {
    throw new DomainError(
      "FORBIDDEN",
      "You do not have permission to perform this action.",
    );
  }

  const nonce = randomBytes(32);
  const expiresAt = new Date(now.getTime() + CHALLENGE_TTL_MS);
  const hash = resourceHash(input.resourceId);

  const challenge = await prisma.$transaction(async (tx) => {
    const created = await tx.step_up_challenge.create({
      data: {
        session_id: activeSessionId,
        nonce: bytesForPrisma(nonce),
        action: input.action,
        resource_hash: hash,
        expires_at: expiresAt,
      },
    });
    await writeAuditLog(tx, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "stepUp.challenge",
      entityType: "step_up_challenge",
      entityId: created.id,
      result: "ALLOW",
      metadata: { action: input.action, resourceHash: hash },
      requestId: context.requestId,
    });
    return created;
  });

  return {
    challengeId: challenge.id,
    nonce: nonce.toString("base64url"),
    expiresAt: expiresAt.toISOString(),
  };
}

type VerifyFailure = {
  readonly ok: false;
  readonly code: "STEP_UP_INVALID" | "RATE_LIMITED";
  readonly message: string;
  readonly details?: Record<string, unknown>;
};

type VerifyOutcome =
  | {
      readonly ok: true;
      readonly grant: string;
      readonly expiresAt: Date;
    }
  | VerifyFailure;

async function issueGrant(
  tx: DbClient,
  input: {
    sessionId: string;
    action: string;
    resourceHash: string;
    now: Date;
  },
): Promise<{ grant: string; expiresAt: Date; grantId: string }> {
  const grant = generateOpaqueToken();
  const tokenHash = hashOpaqueToken(grant);
  const expiresAt = new Date(input.now.getTime() + GRANT_TTL_MS);
  const created = await tx.step_up_grant.create({
    data: {
      session_id: input.sessionId,
      action: input.action,
      resource_hash: input.resourceHash,
      token_hash: tokenHash,
      expires_at: expiresAt,
    },
  });
  return { grant, expiresAt, grantId: created.id };
}

export async function stepUpVerify(
  prisma: TargetPrismaClient,
  actor: Actor,
  sessionId: string | null,
  input: VerifyInput,
  context: StepUpContext,
): Promise<GrantDto> {
  const activeSessionId = requireSessionId(sessionId);
  const now = context.now ?? new Date();

  if (!isGatedAction(input.action) && !isStepUpOnlyAction(input.action)) {
    throw validationError("action", "INVALID", "Unknown gated action.");
  }
  if (!actionAllowsRole(input.action, actor.role)) {
    throw new DomainError(
      "FORBIDDEN",
      "You do not have permission to perform this action.",
    );
  }

  const hash = resourceHash(input.resourceId);
  const outcome = await prisma.$transaction(async (tx): Promise<VerifyOutcome> => {
    if (input.pin !== undefined) {
      const credential = await tx.step_up_credential.findUnique({
        where: { user_id: actor.id },
      });
      if (!credential) {
        await writeAuditLog(tx, {
          orgId: actor.orgId,
          actorId: actor.id,
          action: "stepUp.verify",
          entityType: "step_up_credential",
          entityId: actor.id,
          result: "DENY",
          metadata: {
            method: "pin",
            action: input.action,
            resourceHash: hash,
            reason: "pin_not_set",
          },
          requestId: context.requestId,
        });
        return {
          ok: false,
          code: "STEP_UP_INVALID",
          message: "Step-up PIN is not set.",
        };
      }

      let attempts = credential.failed_attempts;
      let lockedUntil = credential.locked_until;
      if (lockedUntil && lockedUntil.getTime() <= now.getTime()) {
        attempts = 0;
        lockedUntil = null;
      }
      if (lockedUntil && lockedUntil.getTime() > now.getTime()) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((lockedUntil.getTime() - now.getTime()) / 1000),
        );
        await writeAuditLog(tx, {
          orgId: actor.orgId,
          actorId: actor.id,
          action: "stepUp.verify",
          entityType: "step_up_credential",
          entityId: actor.id,
          result: "DENY",
          metadata: {
            method: "pin",
            action: input.action,
            resourceHash: hash,
            reason: "locked",
          },
          requestId: context.requestId,
        });
        return {
          ok: false,
          code: "RATE_LIMITED",
          message: "Step-up PIN is locked. Try again later.",
          details: { retryAfterSeconds },
        };
      }

      const valid = await verifyPassword(input.pin, credential.pin_hash);
      if (!valid) {
        attempts += 1;
        const shouldLock = attempts >= PIN_MAX_ATTEMPTS;
        const nextLockedUntil = shouldLock
          ? new Date(now.getTime() + PIN_LOCK_MS)
          : null;
        await tx.step_up_credential.update({
          where: { user_id: actor.id },
          data: {
            failed_attempts: shouldLock ? PIN_MAX_ATTEMPTS : attempts,
            locked_until: nextLockedUntil,
          },
        });
        await writeAuditLog(tx, {
          orgId: actor.orgId,
          actorId: actor.id,
          action: "stepUp.verify",
          entityType: "step_up_credential",
          entityId: actor.id,
          result: "DENY",
          metadata: {
            method: "pin",
            action: input.action,
            resourceHash: hash,
            reason: shouldLock ? "locked" : "wrong_pin",
          },
          requestId: context.requestId,
        });
        return {
          ok: false,
          code: "STEP_UP_INVALID",
          message: shouldLock
            ? "Invalid PIN. PIN is locked for 15 minutes."
            : "Invalid PIN.",
        };
      }

      await tx.step_up_credential.update({
        where: { user_id: actor.id },
        data: { failed_attempts: 0, locked_until: null },
      });
      const issued = await issueGrant(tx, {
        sessionId: activeSessionId,
        action: input.action,
        resourceHash: hash,
        now,
      });
      await writeAuditLog(tx, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "stepUp.verify",
        entityType: "step_up_grant",
        entityId: issued.grantId,
        result: "ALLOW",
        metadata: {
          method: "pin",
          action: input.action,
          resourceHash: hash,
          sessionId: activeSessionId,
        },
        requestId: context.requestId,
      });
      return { ok: true, grant: issued.grant, expiresAt: issued.expiresAt };
    }

    const session = await tx.device_session.findUnique({
      where: { id: activeSessionId },
      select: { shared_device: true },
    });
    if (!session) {
      throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
    }
    if (session.shared_device) {
      await writeAuditLog(tx, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "stepUp.verify",
        entityType: "step_up_challenge",
        entityId: input.challengeId ?? null,
        result: "DENY",
        metadata: {
          method: "biometric",
          action: input.action,
          resourceHash: hash,
          reason: "shared_device_biometric",
        },
        requestId: context.requestId,
      });
      return {
        ok: false,
        code: "STEP_UP_INVALID",
        message: "Biometric step-up is not available on a shared device.",
      };
    }

    const challengeId = input.challengeId;
    const signature = input.signature;
    if (!challengeId || !signature) {
      throw validationError(
        "body",
        "INVALID",
        "Provide a PIN or challengeId with signature.",
      );
    }
    const challenge = await tx.step_up_challenge.findUnique({
      where: { id: challengeId },
    });
    const challengeValid =
      challenge !== null &&
      challenge.session_id === activeSessionId &&
      challenge.action === input.action &&
      challenge.resource_hash === hash &&
      challenge.used_at === null &&
      challenge.expires_at.getTime() > now.getTime();
    if (!challenge || !challengeValid) {
      await writeAuditLog(tx, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "stepUp.verify",
        entityType: "step_up_challenge",
        entityId: challengeId,
        result: "DENY",
        metadata: {
          method: "biometric",
          action: input.action,
          resourceHash: hash,
          reason: "invalid_challenge",
        },
        requestId: context.requestId,
      });
      return {
        ok: false,
        code: "STEP_UP_INVALID",
        message: "Challenge is invalid, expired, or already used.",
      };
    }

    const key = await tx.device_key.findFirst({
      where: { session_id: activeSessionId, revoked_at: null },
      orderBy: { created_at: "desc" },
    });
    if (!key || key.algorithm !== "ES256") {
      await writeAuditLog(tx, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "stepUp.verify",
        entityType: "device_key",
        entityId: key?.id ?? null,
        result: "DENY",
        metadata: {
          method: "biometric",
          action: input.action,
          resourceHash: hash,
          reason: "no_device_key",
        },
        requestId: context.requestId,
      });
      return {
        ok: false,
        code: "STEP_UP_INVALID",
        message: "No active device key is registered for this session.",
      };
    }

    let signatureValid = false;
    try {
      const publicKey = createPublicKey({
        key: Buffer.from(key.public_key),
        format: "der",
        type: "spki",
      });
      signatureValid = cryptoVerify(
        "sha256",
        signaturePayload(
          challenge.id,
          Buffer.from(challenge.nonce).toString("base64url"),
          challenge.action,
          input.resourceId,
        ),
        publicKey,
        Buffer.from(signature, "base64"),
      );
    } catch {
      signatureValid = false;
    }
    if (!signatureValid) {
      await writeAuditLog(tx, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "stepUp.verify",
        entityType: "step_up_challenge",
        entityId: challenge.id,
        result: "DENY",
        metadata: {
          method: "biometric",
          action: input.action,
          resourceHash: hash,
          reason: "invalid_signature",
        },
        requestId: context.requestId,
      });
      return {
        ok: false,
        code: "STEP_UP_INVALID",
        message: "Biometric signature is invalid.",
      };
    }

    const consumed = await tx.step_up_challenge.updateMany({
      where: { id: challenge.id, used_at: null },
      data: { used_at: now },
    });
    if (consumed.count !== 1) {
      await writeAuditLog(tx, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "stepUp.verify",
        entityType: "step_up_challenge",
        entityId: challenge.id,
        result: "DENY",
        metadata: {
          method: "biometric",
          action: input.action,
          resourceHash: hash,
          reason: "challenge_reused",
        },
        requestId: context.requestId,
      });
      return {
        ok: false,
        code: "STEP_UP_INVALID",
        message: "Challenge is invalid, expired, or already used.",
      };
    }

    const issued = await issueGrant(tx, {
      sessionId: activeSessionId,
      action: input.action,
      resourceHash: hash,
      now,
    });
    await writeAuditLog(tx, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "stepUp.verify",
      entityType: "step_up_grant",
      entityId: issued.grantId,
      result: "ALLOW",
      metadata: {
        method: "biometric",
        action: input.action,
        resourceHash: hash,
        sessionId: activeSessionId,
      },
      requestId: context.requestId,
    });
    return { ok: true, grant: issued.grant, expiresAt: issued.expiresAt };
  });

  if (!outcome.ok) {
    throw new DomainError(outcome.code, outcome.message, {
      ...(outcome.details ? { details: outcome.details } : {}),
    });
  }
  return {
    grant: outcome.grant,
    expiresAt: outcome.expiresAt.toISOString(),
  };
}

export type ConsumeStepUpGrantInput = {
  readonly sessionId: string;
  readonly grant: string;
  readonly action: string;
  readonly resourceId: string | null | undefined;
  readonly orgId: string;
  readonly actorId: string;
  readonly requestId: string;
  readonly now?: Date;
  readonly onDeny?: (reason: string) => Promise<void>;
};

export async function consumeStepUpGrant(
  db: DbClient | TargetPrismaClient,
  input: ConsumeStepUpGrantInput,
): Promise<void> {
  const now = input.now ?? new Date();
  const expectedHash = resourceHash(input.resourceId);
  const tokenHash = hashOpaqueToken(input.grant);
  const grant = await db.step_up_grant.findUnique({
    where: { token_hash: tokenHash },
  });

  let reason: string | null = null;
  if (!grant) {
    reason = "unknown_grant";
  } else if (grant.session_id !== input.sessionId) {
    reason = "session_mismatch";
  } else if (grant.action !== input.action) {
    reason = "action_mismatch";
  } else if (grant.resource_hash !== expectedHash) {
    reason = "resource_mismatch";
  } else if (grant.consumed_at !== null) {
    reason = "already_consumed";
  } else if (grant.expires_at.getTime() <= now.getTime()) {
    reason = "expired";
  }

  if (reason) {
    if (input.onDeny) {
      await input.onDeny(reason);
    }
    throw new DomainError(
      "STEP_UP_INVALID",
      "Step-up grant is invalid or has already been used.",
    );
  }

  const consumed = await db.step_up_grant.updateMany({
    where: { token_hash: tokenHash, consumed_at: null },
    data: { consumed_at: now },
  });
  if (consumed.count !== 1) {
    if (input.onDeny) {
      await input.onDeny("already_consumed");
    }
    throw new DomainError(
      "STEP_UP_INVALID",
      "Step-up grant is invalid or has already been used.",
    );
  }

  await writeAuditLog(db as AuditDb, {
    orgId: input.orgId,
    actorId: input.actorId,
    action: "stepUp.grant.consume",
    entityType: "step_up_grant",
    entityId: grant!.id,
    result: "ALLOW",
    metadata: {
      grantAction: input.action,
      resourceHash: expectedHash,
    },
    requestId: input.requestId,
  });
}

export async function resetPin(
  tx: DbClient,
  rootPrisma: TargetPrismaClient,
  actor: Actor,
  sessionId: string | null,
  targetUserId: string,
  grantToken: string | null,
  context: StepUpContext,
): Promise<{ ok: true }> {
  const now = context.now ?? new Date();
  const activeSessionId = requireSessionId(sessionId);

  const target = await tx.user_account.findUnique({
    where: { id: targetUserId },
    select: { id: true, org_id: true },
  });
  if (!target || target.org_id !== actor.orgId) {
    await writeAuditLog(rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "stepUp.pin.reset",
      entityType: "user_account",
      entityId: targetUserId,
      result: "DENY",
      metadata: { reason: "target_not_found" },
      requestId: context.requestId,
    });
    throw new DomainError("NOT_FOUND", "User was not found.");
  }

  if (!grantToken) {
    await writeAuditLog(rootPrisma, {
      orgId: actor.orgId,
      actorId: actor.id,
      action: "stepUp.pin.reset",
      entityType: "user_account",
      entityId: targetUserId,
      result: "DENY",
      metadata: { reason: "step_up_required" },
      requestId: context.requestId,
    });
    throw new DomainError(
      "STEP_UP_REQUIRED",
      "A valid X-Step-Up-Grant header is required.",
    );
  }

  await consumeStepUpGrant(tx, {
    sessionId: activeSessionId,
    grant: grantToken,
    action: "resetPin",
    resourceId: targetUserId,
    orgId: actor.orgId,
    actorId: actor.id,
    requestId: context.requestId,
    now,
    onDeny: async (reason) => {
      await writeAuditLog(rootPrisma, {
        orgId: actor.orgId,
        actorId: actor.id,
        action: "stepUp.grant.consume",
        entityType: "step_up_grant",
        entityId: null,
        result: "DENY",
        metadata: {
          grantAction: "resetPin",
          resourceHash: resourceHash(targetUserId),
          reason,
        },
        requestId: context.requestId,
      });
    },
  });

  await tx.step_up_credential.deleteMany({
    where: { user_id: targetUserId },
  });
  const targetSessions = await tx.device_session.findMany({
    where: { user_id: targetUserId },
    select: { id: true },
  });
  const targetSessionIds = targetSessions.map((session) => session.id);
  if (targetSessionIds.length > 0) {
    await tx.step_up_grant.updateMany({
      where: {
        session_id: { in: targetSessionIds },
        consumed_at: null,
      },
      data: { consumed_at: now },
    });
    await tx.step_up_challenge.updateMany({
      where: {
        session_id: { in: targetSessionIds },
        used_at: null,
      },
      data: { used_at: now },
    });
  }

  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "stepUp.pin.reset",
    entityType: "user_account",
    entityId: targetUserId,
    result: "ALLOW",
    metadata: { targetUserId },
    requestId: context.requestId,
  });

  return { ok: true };
}
