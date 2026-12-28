import { randomUUID } from "node:crypto";

import type { z } from "zod";

import type { TargetPrismaClient } from "./db";
import { writeAuditLog } from "./audit";
import { loadActor, type Actor, type Role, type SessionResolver } from "./auth";
import { DomainError, fromZodError, mapError } from "./errors";
import {
  executeIdempotent,
  idempotencyRequestHash,
  requireIdempotencyKey,
} from "./idempotency";
import type { DbClient } from "./db";

export type RouteResult = {
  readonly status?: number;
  readonly data: unknown;
  readonly meta?: Record<string, unknown>;
};

export type RouteContext<TBody, TParams, TQuery> = {
  readonly request: Request;
  readonly requestId: string;
  readonly prisma: DbClient;
  readonly rootPrisma: TargetPrismaClient;
  readonly actor: Actor | null;
  readonly sessionId: string | null;
  readonly body: TBody;
  readonly params: TParams;
  readonly query: TQuery;
};

export type RouteDefinition<
  TBody = unknown,
  TParams = Record<string, string>,
  TQuery = Record<string, string>,
> = {
  readonly action: string;
  readonly auth?: "public" | "required";
  readonly roles?: readonly Role[];
  readonly body?: z.ZodType<TBody>;
  readonly params?: z.ZodType<TParams>;
  readonly query?: z.ZodType<TQuery>;
  readonly idempotent?: boolean;
  readonly handler: (
    context: RouteContext<TBody, TParams, TQuery>,
  ) => Promise<RouteResult> | RouteResult;
};

export type RouteLogger = (entry: Record<string, unknown>) => void;

export type RouteDependencies = {
  readonly prisma: TargetPrismaClient;
  readonly resolveSession?: SessionResolver;
  readonly now?: () => Date;
  readonly logger?: RouteLogger;
};

export type RouteHandler = (
  request: Request,
  routeContext?: {
    params?: Promise<Record<string, string>> | Record<string, string>;
  },
) => Promise<Response>;

function parseWithSchema<T>(
  schema: z.ZodType<T> | undefined,
  value: unknown,
  fallback: T,
): T {
  if (!schema) {
    return (value === undefined ? fallback : value) as T;
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw fromZodError(parsed.error);
  }
  return parsed.data;
}

async function parseBody<T>(
  request: Request,
  schema: z.ZodType<T> | undefined,
): Promise<T> {
  if (!schema) {
    return undefined as T;
  }
  let text: string;
  try {
    text = await request.text();
  } catch {
    throw new DomainError("VALIDATION_FAILED", "Could not read request body.", {
      fields: [
        {
          path: "body",
          code: "INVALID",
          message: "Could not read request body.",
        },
      ],
    });
  }
  let raw: unknown;
  if (text.length > 0) {
    try {
      raw = JSON.parse(text);
    } catch {
      throw new DomainError(
        "VALIDATION_FAILED",
        "Request body must be valid JSON.",
        {
          fields: [
            {
              path: "body",
              code: "INVALID_JSON",
              message: "Request body must be valid JSON.",
            },
          ],
        },
      );
    }
  }
  return parseWithSchema(schema, raw, undefined as T);
}

async function parseRequestParts<TParams, TQuery>(
  request: Request,
  routeContext:
    | { params?: Promise<Record<string, string>> | Record<string, string> }
    | undefined,
  definition: RouteDefinition<unknown, TParams, TQuery>,
): Promise<{ params: TParams; query: TQuery }> {
  const rawParams = routeContext?.params ? await routeContext.params : {};
  const rawQuery = Object.fromEntries(new URL(request.url).searchParams.entries());
  const params = parseWithSchema(
    definition.params,
    rawParams,
    rawParams as TParams,
  );
  const query = parseWithSchema(
    definition.query,
    rawQuery,
    rawQuery as TQuery,
  );
  return { params, query };
}

function buildSuccessBody(result: RouteResult, requestId: string): unknown {
  const body: Record<string, unknown> = {
    data: result.data,
    requestId,
  };
  if (result.meta !== undefined) {
    body.meta = result.meta;
  }
  return body;
}

function buildErrorBody(
  error: DomainError,
  requestId: string,
): Record<string, unknown> {
  const errorBody: Record<string, unknown> = {
    code: error.code,
    message: error.message,
  };
  if (error.fields && error.fields.length > 0) {
    errorBody.fields = error.fields;
  }
  if (error.details !== undefined) {
    errorBody.details = error.details;
  }
  return { error: errorBody, requestId };
}

function extractRequestId(body: unknown, fallback: string): string {
  if (
    body !== null &&
    typeof body === "object" &&
    typeof (body as { requestId?: unknown }).requestId === "string"
  ) {
    return (body as { requestId: string }).requestId;
  }
  return fallback;
}

function jsonResponse(
  status: number,
  body: unknown,
  requestId: string,
): Response {
  return Response.json(body, {
    status,
    headers: { "x-request-id": requestId },
  });
}

export function createRouteHandler<
  TBody = unknown,
  TParams = Record<string, string>,
  TQuery = Record<string, string>,
>(
  definition: RouteDefinition<TBody, TParams, TQuery>,
  dependencies: RouteDependencies,
): RouteHandler {
  const authMode = definition.auth ?? "required";
  const logger: RouteLogger =
    dependencies.logger ??
    ((entry) => {
      console.error(JSON.stringify(entry));
    });

  return async (request, routeContext) => {
    const requestId = randomUUID();
    const now = dependencies.now ? dependencies.now() : new Date();
    let actor: Actor | null = null;
    let sessionId: string | null = null;
    let pathname = "";
    try {
      pathname = new URL(request.url).pathname;
    } catch {
      pathname = "unknown";
    }

    try {
      if (authMode !== "public") {
        const session = dependencies.resolveSession
          ? await dependencies.resolveSession(request)
          : null;
        if (!session) {
          throw new DomainError(
            "UNAUTHENTICATED",
            "Authentication is required.",
          );
        }
        actor = await loadActor(dependencies.prisma, session.userId, now);
        if (!actor) {
          throw new DomainError(
            "UNAUTHENTICATED",
            "Authentication is required.",
          );
        }
        sessionId = session.sessionId ?? null;
        if (definition.roles && !definition.roles.includes(actor.role)) {
          await writeAuditLog(dependencies.prisma, {
            orgId: actor.orgId,
            actorId: actor.id,
            action: definition.action,
            entityType: null,
            entityId: null,
            result: "DENY",
            metadata: { reason: "forbidden_role" },
            requestId,
          });
          throw new DomainError(
            "FORBIDDEN",
            "You do not have permission to perform this action.",
          );
        }
      }

      const { params, query } = await parseRequestParts(
        request,
        routeContext,
        definition as RouteDefinition<unknown, TParams, TQuery>,
      );
      const body = await parseBody(request, definition.body);

      if (definition.idempotent) {
        if (!actor) {
          throw new DomainError(
            "UNAUTHENTICATED",
            "Authentication is required for idempotent requests.",
          );
        }
        const key = requireIdempotencyKey(request);
        const requestHash = idempotencyRequestHash({ body, params });
        const outcome = await executeIdempotent(
          dependencies.prisma,
          {
            orgId: actor.orgId,
            actorId: actor.id,
            key,
            action: definition.action,
            requestHash,
            now,
          },
          async (tx) => {
            const result = await definition.handler({
              request,
              requestId,
              prisma: tx,
              rootPrisma: dependencies.prisma,
              actor,
              sessionId,
              body,
              params,
              query,
            });
            return {
              status: result.status ?? 200,
              body: buildSuccessBody(result, requestId),
            };
          },
        );
        return jsonResponse(
          outcome.status,
          outcome.body,
          extractRequestId(outcome.body, requestId),
        );
      }

      const result = await definition.handler({
        request,
        requestId,
        prisma: dependencies.prisma as DbClient,
        rootPrisma: dependencies.prisma,
        actor,
        sessionId,
        body,
        params,
        query,
      });
      const status = result.status ?? 200;
      const responseBody = buildSuccessBody(result, requestId);
      return jsonResponse(status, responseBody, requestId);
    } catch (error) {
      const domainError = mapError(error);
      if (domainError.code === "INTERNAL_ERROR") {
        const errorName =
          error instanceof Error ? error.name : "UnknownError";
        logger({
          level: "error",
          requestId,
          action: definition.action,
          method: request.method,
          path: pathname,
          errorName,
          organizationId: actor?.orgId,
          actorId: actor?.id,
        });
      }
      return jsonResponse(
        domainError.status,
        buildErrorBody(domainError, requestId),
        requestId,
      );
    }
  };
}
