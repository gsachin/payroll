import { randomUUID } from "node:crypto";

import { cookies, headers } from "next/headers";

import { DomainError, mapError } from "@/server/platform/errors";
import { getTargetPrisma } from "@/server/platform/runtime";
import type { ActionContext, ActionResult } from "@/server/web/actions-core";
import {
  resolveWebSession,
  WEB_SESSION_COOKIE,
} from "@/server/web/session-core";
import { rupeesToPaise } from "@/server/domain/policy/rules";
import type { FormState } from "./types";

function headerIp(headerStore: Awaited<ReturnType<typeof headers>>): string {
  const forwarded = headerStore.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const real = headerStore.get("x-real-ip")?.trim();
  return real && real.length > 0 ? real : "unknown";
}

export async function loadActionContext(
  requestId: string,
): Promise<ActionContext> {
  const cookieStore = await cookies();
  const token = cookieStore.get(WEB_SESSION_COOKIE)?.value;
  if (!token) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  const prisma = getTargetPrisma();
  const session = await resolveWebSession(prisma, token);
  if (!session) {
    throw new DomainError("UNAUTHENTICATED", "Authentication is required.");
  }
  const headerStore = await headers();
  return {
    prisma,
    actor: session.actor,
    sessionId: session.sessionId,
    requestId,
    ip: headerIp(headerStore),
  };
}

export function toFormError(error: DomainError) {
  return {
    code: error.code,
    message: error.message,
    ...(error.fields ? { fields: error.fields } : {}),
    ...(error.details ? { details: error.details } : {}),
  };
}

export async function runAction<T>(
  fn: (ctx: ActionContext) => Promise<ActionResult<T>>,
): Promise<FormState<T>> {
  const requestId = randomUUID();
  try {
    const ctx = await loadActionContext(requestId);
    const result = await fn(ctx);
    if (result.ok) {
      return { status: "success", requestId, data: result.data };
    }
    return { status: "error", requestId, error: result.error };
  } catch (error) {
    return {
      status: "error",
      requestId,
      error: toFormError(mapError(error)),
    };
  }
}

export function textValue(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export function requiredText(formData: FormData, key: string): string {
  const value = textValue(formData, key).trim();
  if (value.length === 0) {
    throw new DomainError("VALIDATION_FAILED", `${key} is required.`, {
      fields: [{ path: key, code: "REQUIRED", message: `${key} is required.` }],
    });
  }
  return value;
}

export function optionalText(formData: FormData, key: string): string | undefined {
  const value = textValue(formData, key).trim();
  return value.length > 0 ? value : undefined;
}

export function optionalRawText(
  formData: FormData,
  key: string,
): string | undefined {
  const value = textValue(formData, key);
  return value.length > 0 ? value : undefined;
}

export function intValue(formData: FormData, key: string): number {
  const raw = requiredText(formData, key);
  if (!/^\d+$/.test(raw)) {
    throw new DomainError("VALIDATION_FAILED", `${key} must be an integer.`, {
      fields: [
        { path: key, code: "INVALID", message: `${key} must be an integer.` },
      ],
    });
  }
  return Number.parseInt(raw, 10);
}

export function optionalIntValue(
  formData: FormData,
  key: string,
): number | undefined {
  const raw = optionalText(formData, key);
  if (raw === undefined) return undefined;
  return intValue(formData, key);
}

export function checkboxValue(formData: FormData, key: string): boolean {
  const value = formData.get(key);
  return value === "on" || value === "true" || value === "1";
}

export function optionalPaiseValue(
  formData: FormData,
  key: string,
): number | undefined {
  const raw = optionalText(formData, key);
  if (raw === undefined) return undefined;
  try {
    return rupeesToPaise(raw);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Enter a valid rupee amount.";
    throw new DomainError("VALIDATION_FAILED", message, {
      fields: [{ path: key, code: "INVALID", message }],
    });
  }
}

export function requiredPaiseValue(formData: FormData, key: string): number {
  const raw = requiredText(formData, key);
  try {
    return rupeesToPaise(raw);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Enter a valid rupee amount.";
    throw new DomainError("VALIDATION_FAILED", message, {
      fields: [{ path: key, code: "INVALID", message }],
    });
  }
}

export function signedPaiseValue(formData: FormData, key: string): number {
  const raw = requiredText(formData, key);
  const negative = raw.startsWith("-");
  const magnitude = negative ? raw.slice(1) : raw;
  let units = 0;
  try {
    units = rupeesToPaise(magnitude);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Enter a valid rupee amount.";
    throw new DomainError("VALIDATION_FAILED", message, {
      fields: [{ path: key, code: "INVALID", message }],
    });
  }
  if (units === 0) {
    throw new DomainError("VALIDATION_FAILED", "Enter a non-zero rupee amount.", {
      fields: [
        {
          path: key,
          code: "INVALID",
          message: "Enter a non-zero rupee amount.",
        },
      ],
    });
  }
  return negative ? -units : units;
}

export function weeklyOffDaysValue(formData: FormData): number[] {
  return formData
    .getAll("weeklyOffDays")
    .map((entry) => (typeof entry === "string" ? entry : ""))
    .filter((entry) => entry.length > 0)
    .map((entry) => Number.parseInt(entry, 10));
}
