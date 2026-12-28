import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

import bcrypt from "bcryptjs";

export const REFRESH_GRACE_WINDOW_MS = 60_000;
export const PASSWORD_RESET_TTL_MS = 15 * 60_000;

const DEFAULT_ACCESS_TOKEN_TTL_SECONDS = 900;
const DEFAULT_REFRESH_TOKEN_TTL_DAYS = 30;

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

export function accessTokenTtlSeconds(): number {
  return positiveIntegerEnv(
    "ACCESS_TOKEN_TTL_SECONDS",
    DEFAULT_ACCESS_TOKEN_TTL_SECONDS,
  );
}

export function refreshTokenExpiresAt(now: Date): Date {
  const days = positiveIntegerEnv(
    "REFRESH_TOKEN_TTL_DAYS",
    DEFAULT_REFRESH_TOKEN_TTL_DAYS,
  );
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
}

function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error("AUTH_SECRET is required to sign and verify access tokens");
  }
  return secret;
}

export function generateOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashOpaqueToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export type AccessTokenClaims = {
  readonly userId: string;
  readonly sessionId: string;
};

function encodeJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function sign(data: string, secret: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

export function signAccessToken(
  claims: AccessTokenClaims,
  now: Date = new Date(),
): string {
  const issuedAt = Math.floor(now.getTime() / 1000);
  const expiresAt = issuedAt + accessTokenTtlSeconds();
  const header = encodeJson({ alg: "HS256", typ: "JWT" });
  const payload = encodeJson({
    sub: claims.userId,
    sid: claims.sessionId,
    iat: issuedAt,
    exp: expiresAt,
  });
  const data = `${header}.${payload}`;
  const signature = sign(data, getAuthSecret());
  return `${data}.${signature}`;
}

export function verifyAccessToken(
  token: string,
  now: Date = new Date(),
): AccessTokenClaims | null {
  const secret = getAuthSecret();
  const parts = token.split(".");
  if (parts.length !== 3) {
    return null;
  }
  const [headerPart, payloadPart, signaturePart] = parts;
  if (!headerPart || !payloadPart || !signaturePart) {
    return null;
  }
  try {
    const expected = Buffer.from(sign(`${headerPart}.${payloadPart}`, secret));
    const actual = Buffer.from(signaturePart);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      return null;
    }
    const header = JSON.parse(
      Buffer.from(headerPart, "base64url").toString("utf8"),
    ) as { alg?: unknown; typ?: unknown };
    if (header.alg !== "HS256" || header.typ !== "JWT") {
      return null;
    }
    const payload = JSON.parse(
      Buffer.from(payloadPart, "base64url").toString("utf8"),
    ) as { sub?: unknown; sid?: unknown; exp?: unknown };
    if (typeof payload.sub !== "string" || typeof payload.sid !== "string") {
      return null;
    }
    if (typeof payload.exp !== "number") {
      return null;
    }
    if (payload.exp <= Math.floor(now.getTime() / 1000)) {
      return null;
    }
    return { userId: payload.sub, sessionId: payload.sid };
  } catch {
    return null;
  }
}
