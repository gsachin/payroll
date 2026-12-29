import { z } from "zod";

import { isValidDateOnly } from "../policy/policySchemas";

const calendarDateSchema = (label: string) =>
  z.string().refine(isValidDateOnly, {
    message: `${label} must be a YYYY-MM-DD date.`,
  });

/**
 * PPL-04 / openapi.yaml `ExitReq`: the person's last working date and why
 * they leave. The reason is stored on the placement and in the settlement
 * snapshot.
 */
export const EXIT_REASONS = [
  "RESIGNATION",
  "TERMINATION",
  "CONTRACT_END",
  "RETIREMENT",
  "OTHER",
] as const;

export const exitReqSchema = z.object({
  lastWorkingDate: calendarDateSchema("lastWorkingDate"),
  reason: z.enum(EXIT_REASONS),
  note: z.string().max(2000).optional(),
});

export const settlementIdParamsSchema = z.object({
  id: z.string().uuid("id must be a UUID."),
});

/** openapi.yaml `ReasonReq`: why the settlement is frozen, plus its version. */
export const reasonReqSchema = z
  .object({
    reason: z.string().min(1, "reason is required.").max(500),
    version: z.number().int().min(0, "version must not be negative."),
  })
  .superRefine((value, context) => {
    if (value.reason.trim().length === 0) {
      context.addIssue({
        code: "custom",
        path: ["reason"],
        message: "reason must not be blank.",
      });
    }
  });

/** openapi.yaml `MoneyOutReq`: the money-out date, reference and version. */
export const moneyOutReqSchema = z
  .object({
    paidOn: calendarDateSchema("paidOn"),
    reference: z.string().min(1, "reference is required.").max(200),
    version: z.number().int().min(0, "version must not be negative."),
  })
  .superRefine((value, context) => {
    if (value.reference.trim().length === 0) {
      context.addIssue({
        code: "custom",
        path: ["reference"],
        message: "reference must not be blank.",
      });
    }
  });

export type ExitReq = z.infer<typeof exitReqSchema>;
export type ReasonReq = z.infer<typeof reasonReqSchema>;
export type MoneyOutReq = z.infer<typeof moneyOutReqSchema>;
export type SettlementIdParams = z.infer<typeof settlementIdParamsSchema>;
