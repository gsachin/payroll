import { z } from "zod";

import { isValidDateOnly } from "../policy/policySchemas";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const calendarDateSchema = (label: string) =>
  z.string().refine(isValidDateOnly, {
    message: `${label} must be a YYYY-MM-DD date.`,
  });

export const advanceReqSchema = z.object({
  employeeIds: z
    .array(z.string().uuid("employeeIds entries must be UUIDs."))
    .min(1, "employeeIds must include at least one employee."),
  amountPaise: z
    .number()
    .int("amountPaise must be an integer number of paise.")
    .positive("amountPaise must be greater than zero."),
  givenOn: calendarDateSchema("givenOn"),
  clientId: z.string().uuid("clientId must be a UUID.").optional(),
  projectId: z.string().uuid("projectId must be a UUID.").optional(),
  note: z.string().max(500, "note must be at most 500 characters.").optional(),
});

export const advanceAdjustReqSchema = z.object({
  deltaPaise: z
    .number()
    .int("deltaPaise must be an integer number of paise.")
    .refine((value) => value !== 0, {
      message: "deltaPaise must not be zero.",
    }),
  note: z
    .string()
    .min(1, "note is required.")
    .max(500, "note must be at most 500 characters."),
});

export const recoveryReqSchema = z.object({
  employeeId: z.string().uuid("employeeId must be a UUID."),
  category: z
    .string()
    .min(1, "category is required.")
    .max(100, "category must be at most 100 characters."),
  amountPaise: z
    .number()
    .int("amountPaise must be an integer number of paise.")
    .positive("amountPaise must be greater than zero."),
  effectiveDate: calendarDateSchema("effectiveDate"),
  reason: z
    .string()
    .min(1, "reason is required.")
    .max(500, "reason must be at most 500 characters."),
});

export const advanceParamsSchema = z.object({
  id: z.string().uuid("id must be a UUID."),
});

export const advanceListQuerySchema = z.object({
  cursor: z
    .string()
    .min(1)
    .refine((value) => decodeAdvanceCursor(value) !== null, {
      message: "cursor is invalid.",
    })
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export type AdvanceReq = z.infer<typeof advanceReqSchema>;
export type AdvanceAdjustReq = z.infer<typeof advanceAdjustReqSchema>;
export type RecoveryReq = z.infer<typeof recoveryReqSchema>;
export type AdvanceListQuery = z.infer<typeof advanceListQuerySchema>;

export type AdvanceDto = {
  readonly id: string;
  readonly employeeId: string;
  readonly givenPaise: number;
  readonly repaidPaise: number;
  readonly outstandingPaise: number;
  readonly givenOn: string;
};

export type RecoveryDto = {
  readonly id: string;
  readonly employeeId: string;
  readonly category: string;
  readonly amountPaise: number;
  readonly effectiveDate: string;
  readonly reason: string;
  readonly status: string;
};

export type AdvanceListPage = {
  readonly data: readonly AdvanceDto[];
  readonly meta: {
    readonly hasMore: boolean;
    readonly nextCursor?: string;
  };
};

export type RecoveryListPage = {
  readonly data: readonly RecoveryDto[];
  readonly meta: {
    readonly hasMore: boolean;
    readonly nextCursor?: string;
  };
};

export type AdvanceCursor = {
  readonly t: string;
  readonly i: string;
};

export function encodeAdvanceCursor(cursor: AdvanceCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function decodeAdvanceCursor(cursor: string): AdvanceCursor | null {
  try {
    const decoded = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    ) as { t?: unknown; i?: unknown };
    if (
      typeof decoded.t !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(decoded.t) ||
      typeof decoded.i !== "string" ||
      !UUID_PATTERN.test(decoded.i)
    ) {
      return null;
    }
    return { t: decoded.t, i: decoded.i };
  } catch {
    return null;
  }
}
