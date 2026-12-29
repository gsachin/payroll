import { randomUUID } from "node:crypto";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { TargetPrismaClient } from "../platform/db";
import { getTargetPrisma } from "../platform/runtime";
import {
  resolveWebSession,
  WEB_SESSION_COOKIE,
  type WebSession,
} from "./session-core";

export type PageContext = {
  readonly prisma: TargetPrismaClient;
  readonly session: WebSession;
  readonly token: string;
  readonly requestId: string;
};

export async function requirePageSession(): Promise<PageContext> {
  const cookieStore = await cookies();
  const token = cookieStore.get(WEB_SESSION_COOKIE)?.value;
  if (!token) {
    redirect("/login");
  }
  const prisma = getTargetPrisma();
  const session = await resolveWebSession(prisma, token);
  if (!session) {
    redirect("/login");
  }
  return { prisma, session, token, requestId: randomUUID() };
}
