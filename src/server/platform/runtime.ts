import { resolveRequestSession } from "../domain/identity/service";
import { createTargetPrisma, type TargetPrismaClient } from "./db";
import {
  createRouteHandler,
  type RouteDefinition,
  type RouteDependencies,
  type RouteHandler,
} from "./route";

let cached: { url: string; client: TargetPrismaClient } | null = null;

export function getTargetPrisma(): TargetPrismaClient {
  const url = process.env.TARGET_DATABASE_URL;
  if (!url) {
    throw new Error("TARGET_DATABASE_URL is required for mobile API routes");
  }
  if (!cached || cached.url !== url) {
    if (cached) {
      const previous = cached.client;
      void previous.$disconnect().catch(() => undefined);
    }
    cached = { url, client: createTargetPrisma(url) };
  }
  return cached.client;
}

export async function disconnectTargetPrisma(): Promise<void> {
  const current = cached;
  cached = null;
  if (current) {
    await current.client.$disconnect();
  }
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) {
      return first;
    }
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp && realIp.length > 0 ? realIp : "unknown";
}

export function createMobileRoute<
  TBody = unknown,
  TParams = Record<string, string>,
  TQuery = Record<string, string>,
>(definition: RouteDefinition<TBody, TParams, TQuery>): RouteHandler {
  const dependencies: RouteDependencies = {
    get prisma() {
      return getTargetPrisma();
    },
    resolveSession: (request) =>
      resolveRequestSession(getTargetPrisma(), request),
  };
  return createRouteHandler(definition, dependencies);
}

export type { TargetPrismaClient };
