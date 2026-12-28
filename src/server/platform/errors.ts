import type { ZodError } from "zod";

export type ErrorCode =
  | "VALIDATION_FAILED"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "DUPLICATE"
  | "HAS_HISTORY"
  | "VERSION_CONFLICT"
  | "STEP_UP_REQUIRED"
  | "STEP_UP_INVALID"
  | "IDEMPOTENCY_CONFLICT"
  | "BUSINESS_RULE"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

const STATUS_BY_CODE: Readonly<Record<ErrorCode, number>> = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  DUPLICATE: 409,
  HAS_HISTORY: 409,
  VERSION_CONFLICT: 412,
  STEP_UP_REQUIRED: 412,
  STEP_UP_INVALID: 412,
  IDEMPOTENCY_CONFLICT: 409,
  BUSINESS_RULE: 422,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
};

export type FieldError = {
  readonly path: string;
  readonly code: string;
  readonly message: string;
};

export type DomainErrorOptions = {
  readonly status?: number;
  readonly fields?: readonly FieldError[];
  readonly details?: Record<string, unknown>;
};

export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly fields?: readonly FieldError[];
  readonly details?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    message: string,
    options: DomainErrorOptions = {},
  ) {
    super(message);
    this.name = "DomainError";
    this.code = code;
    this.status = options.status ?? STATUS_BY_CODE[code];
    this.fields = options.fields;
    this.details = options.details;
  }
}

export function fromZodError(error: ZodError): DomainError {
  const fields: FieldError[] = error.issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.map(String).join(".") : "body",
    code: issue.code.toUpperCase(),
    message: issue.message,
  }));
  return new DomainError("VALIDATION_FAILED", "Request validation failed.", {
    fields,
  });
}

export function mapError(error: unknown): DomainError {
  if (error instanceof DomainError) {
    return error;
  }
  return new DomainError("INTERNAL_ERROR", "An unexpected error occurred.");
}
