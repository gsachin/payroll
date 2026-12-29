import { z } from "zod";

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const invoiceKindSchema = z.enum(["REGULAR", "SUPPLEMENTARY"]);

export const invoiceStatusSchema = z.enum([
  "GENERATED",
  "PARTIALLY_PAID",
  "PAID",
  "VOID",
]);

export const invoicePreviewQuerySchema = z.object({
  projectId: z.string().uuid("projectId must be a UUID."),
  month: z.string().regex(MONTH_PATTERN, "month must be YYYY-MM."),
  kind: invoiceKindSchema,
});

export const invoiceReqSchema = z.object({
  projectId: z.string().uuid("projectId must be a UUID."),
  month: z.string().regex(MONTH_PATTERN, "month must be YYYY-MM."),
  kind: invoiceKindSchema,
});

export const invoicesQuerySchema = z.object({
  status: invoiceStatusSchema.optional(),
  clientId: z.string().uuid("clientId must be a UUID.").optional(),
  projectId: z.string().uuid("projectId must be a UUID.").optional(),
  cursor: z
    .string()
    .min(1)
    .refine((value) => decodeInvoiceCursor(value) !== null, {
      message: "cursor is invalid.",
    })
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export const invoiceIdParamsSchema = z.object({
  id: z.string().uuid("id must be a UUID."),
});

export const voidInvoiceReqSchema = z.object({
  reason: z.string().min(1, "reason must not be empty."),
  version: z.number().int().min(1),
});

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isValidDateOnly(value: string): boolean {
  if (!DATE_PATTERN.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

export const paymentMethodSchema = z.enum([
  "BANK_TRANSFER",
  "UPI",
  "CHEQUE",
  "CASH",
  "OTHER",
]);

export const paymentReqSchema = z.object({
  amountPaise: z.number().int("amountPaise must be an integer.").positive(
    "amountPaise must be greater than zero.",
  ),
  receivedOn: z
    .string()
    .refine(isValidDateOnly, "receivedOn must be a valid date (YYYY-MM-DD)."),
  method: paymentMethodSchema,
  reference: z.string().optional(),
});

export const reversalReqSchema = z.object({
  reason: z.string().min(1, "reason must not be empty."),
});

export const creditNoteLineReqSchema = z.object({
  invoiceLineId: z.string().uuid("invoiceLineId must be a UUID."),
  taxablePaise: z
    .number()
    .int("taxablePaise must be an integer.")
    .positive("taxablePaise must be greater than zero."),
});

export const creditNoteReqSchema = z.object({
  reason: z.string().min(1, "reason must not be empty."),
  lines: z
    .array(creditNoteLineReqSchema)
    .min(1, "lines must contain at least one line."),
});

export const paymentsQuerySchema = z.object({
  cursor: z
    .string()
    .min(1)
    .refine((value) => decodePaymentCursor(value) !== null, {
      message: "cursor is invalid.",
    })
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export const invoicePaymentParamsSchema = z.object({
  id: z.string().uuid("id must be a UUID."),
  paymentId: z.string().uuid("paymentId must be a UUID."),
});

export type PaymentReq = z.infer<typeof paymentReqSchema>;
export type ReversalReq = z.infer<typeof reversalReqSchema>;
export type CreditNoteLineReq = z.infer<typeof creditNoteLineReqSchema>;
export type CreditNoteReq = z.infer<typeof creditNoteReqSchema>;
export type PaymentsQuery = z.infer<typeof paymentsQuerySchema>;
export type InvoicePaymentParams = z.infer<typeof invoicePaymentParamsSchema>;

export type PaymentCursor = {
  readonly t: string;
  readonly i: string;
};

export function encodePaymentCursor(cursor: PaymentCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function decodePaymentCursor(cursor: string): PaymentCursor | null {
  try {
    const decoded = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    ) as { t?: unknown; i?: unknown };
    if (
      typeof decoded.t !== "string" ||
      typeof decoded.i !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(decoded.t) ||
      !UUID_PATTERN.test(decoded.i)
    ) {
      return null;
    }
    return { t: decoded.t, i: decoded.i };
  } catch {
    return null;
  }
}

export type InvoicePreviewQuery = z.infer<typeof invoicePreviewQuerySchema>;
export type InvoiceReq = z.infer<typeof invoiceReqSchema>;
export type InvoicesQuery = z.infer<typeof invoicesQuerySchema>;
export type InvoiceIdParams = z.infer<typeof invoiceIdParamsSchema>;
export type VoidInvoiceReq = z.infer<typeof voidInvoiceReqSchema>;

export type InvoiceCursor = {
  readonly t: string;
  readonly i: string;
};

export function encodeInvoiceCursor(cursor: InvoiceCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function decodeInvoiceCursor(cursor: string): InvoiceCursor | null {
  try {
    const decoded = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    ) as { t?: unknown; i?: unknown };
    if (
      typeof decoded.t !== "string" ||
      typeof decoded.i !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(decoded.t) ||
      !UUID_PATTERN.test(decoded.i)
    ) {
      return null;
    }
    return { t: decoded.t, i: decoded.i };
  } catch {
    return null;
  }
}
