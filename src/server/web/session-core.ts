import { loadActor, type Actor } from "../platform/auth";
import type { TargetPrismaClient } from "../platform/db";
import { resolveRequestSession } from "../domain/identity/service";

export const WEB_SESSION_COOKIE = "erp_web_session";
export const WEB_DEVICE_COOKIE = "erp_web_device";

export type WebSession = {
  readonly actor: Actor;
  readonly userId: string;
  readonly sessionId: string;
};

export async function resolveWebSession(
  prisma: TargetPrismaClient,
  token: string | null | undefined,
  now: Date = new Date(),
): Promise<WebSession | null> {
  const trimmed = token?.trim();
  if (!trimmed) {
    return null;
  }
  const request = new Request("http://web.local/session", {
    headers: { authorization: `Bearer ${trimmed}` },
  });
  const identity = await resolveRequestSession(prisma, request, now);
  if (!identity?.sessionId) {
    return null;
  }
  const actor = await loadActor(prisma, identity.userId, now);
  if (!actor) {
    return null;
  }
  return {
    actor,
    userId: identity.userId,
    sessionId: identity.sessionId,
  };
}
