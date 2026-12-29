"use server";

import { revalidatePath } from "next/cache";

import {
  createCreditNoteCore,
  createInvoiceCore,
  recordPaymentCore,
  reversePaymentCore,
  voidInvoiceCore,
} from "@/server/web/actions-core";
import {
  intValue,
  optionalRawText,
  optionalText,
  requiredPaiseValue,
  requiredText,
  runAction,
} from "./shared";
import type { FormState } from "./types";

export async function createInvoiceAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const pin = optionalRawText(formData, "pin");
    const result = await createInvoiceCore(
      ctx,
      {
        projectId: requiredText(formData, "projectId"),
        month: requiredText(formData, "month"),
        kind: requiredText(formData, "kind"),
      },
      pin,
    );
    if (result.ok) {
      revalidatePath("/invoices");
      revalidatePath(`/invoices/${result.data.id}`);
    }
    return result;
  });
}

export async function voidInvoiceAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const pin = optionalRawText(formData, "pin");
    const result = await voidInvoiceCore(
      ctx,
      id,
      {
        reason: requiredText(formData, "reason"),
        version: intValue(formData, "version"),
      },
      pin,
    );
    if (result.ok) {
      revalidatePath("/invoices");
      revalidatePath(`/invoices/${id}`);
    }
    return result;
  });
}

export async function recordPaymentAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const pin = optionalRawText(formData, "pin");
    const reference = optionalText(formData, "reference");
    const result = await recordPaymentCore(
      ctx,
      id,
      {
        amountPaise: requiredPaiseValue(formData, "amount"),
        receivedOn: requiredText(formData, "receivedOn"),
        method: requiredText(formData, "method"),
        ...(reference !== undefined ? { reference } : {}),
      },
      pin,
    );
    if (result.ok) {
      revalidatePath("/invoices");
      revalidatePath(`/invoices/${id}`);
    }
    return result;
  });
}

export async function reversePaymentAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const paymentId = requiredText(formData, "paymentId");
    const pin = optionalRawText(formData, "pin");
    const result = await reversePaymentCore(
      ctx,
      id,
      paymentId,
      { reason: requiredText(formData, "reason") },
      pin,
    );
    if (result.ok) {
      revalidatePath("/invoices");
      revalidatePath(`/invoices/${id}`);
    }
    return result;
  });
}

export async function createCreditNoteAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const pin = optionalRawText(formData, "pin");
    const result = await createCreditNoteCore(
      ctx,
      id,
      {
        reason: requiredText(formData, "reason"),
        lines: [
          {
            invoiceLineId: requiredText(formData, "invoiceLineId"),
            taxablePaise: requiredPaiseValue(formData, "taxable"),
          },
        ],
      },
      pin,
    );
    if (result.ok) {
      revalidatePath("/invoices");
      revalidatePath(`/invoices/${id}`);
    }
    return result;
  });
}
