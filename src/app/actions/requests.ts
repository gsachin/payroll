"use server";

import { revalidatePath } from "next/cache";

import {
  addRequestMessageCore,
  cancelRequestCore,
  createRequestCore,
  decideRequestCore,
  uploadReceiptCore,
} from "@/server/web/actions-core";
import {
  intValue,
  optionalPaiseValue,
  optionalRawText,
  optionalText,
  requiredPaiseValue,
  requiredText,
  runAction,
} from "./shared";
import type { FormState } from "./types";

export async function createLeaveRequestAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const message = optionalText(formData, "message");
    const result = await createRequestCore(ctx, {
      type: "LEAVE",
      leaveTypeId: requiredText(formData, "leaveTypeId"),
      fromDate: requiredText(formData, "fromDate"),
      toDate: requiredText(formData, "toDate"),
      ...(message !== undefined ? { message } : {}),
    });
    if (result.ok) {
      revalidatePath("/requests");
      revalidatePath("/me/leave");
    }
    return result;
  });
}

export async function submitExpenseAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return {
        ok: false as const,
        error: {
          code: "VALIDATION_FAILED" as const,
          message: "A receipt file is required.",
          fields: [
            {
              path: "file",
              code: "REQUIRED",
              message: "A receipt file is required.",
            },
          ],
        },
      };
    }
    const receipt = await uploadReceiptCore(ctx, {
      fileName: file.name,
      contentType: file.type,
      bytes: new Uint8Array(await file.arrayBuffer()),
    });
    if (!receipt.ok) {
      return { ok: false as const, error: receipt.error };
    }
    const message = optionalText(formData, "message");
    const result = await createRequestCore(ctx, {
      type: "EXPENSE",
      amountPaise: requiredPaiseValue(formData, "amount"),
      expenseDate: requiredText(formData, "expenseDate"),
      category: requiredText(formData, "category"),
      receiptFileId: receipt.data.fileId,
      ...(message !== undefined ? { message } : {}),
    });
    if (result.ok) {
      revalidatePath("/requests");
      revalidatePath("/me/expenses");
    }
    return result;
  });
}

export async function createQueryRequestAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const workDate = optionalText(formData, "workDate");
    const result = await createRequestCore(ctx, {
      type: requiredText(formData, "type"),
      category: requiredText(formData, "category"),
      message: requiredText(formData, "message"),
      ...(workDate !== undefined ? { workDate } : {}),
    });
    if (result.ok) {
      revalidatePath("/requests");
      revalidatePath("/requests/new");
    }
    return result;
  });
}

export async function createProfileChangeRequestAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const fields = [
      "fullName",
      "mobile",
      "bankAccountName",
      "bankAccountNumber",
      "bankIfsc",
      "idNumber",
    ] as const;
    const changes: Record<string, string> = {};
    for (const field of fields) {
      const value = optionalText(formData, field);
      if (value !== undefined) {
        changes[field] = value;
      }
    }
    const pin = optionalRawText(formData, "pin");
    const result = await createRequestCore(
      ctx,
      { type: "PROFILE_CHANGE", changes },
      pin,
    );
    if (result.ok) {
      revalidatePath("/requests");
      revalidatePath("/me/profile");
    }
    return result;
  });
}

export async function addRequestMessageAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const result = await addRequestMessageCore(ctx, id, {
      body: requiredText(formData, "body"),
    });
    if (result.ok) {
      revalidatePath("/requests");
      revalidatePath(`/requests/${id}`);
    }
    return result;
  });
}

export async function decideRequestAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const comment = optionalText(formData, "comment");
    const approvedAmountPaise = optionalPaiseValue(
      formData,
      "approvedAmount",
    );
    const result = await decideRequestCore(ctx, id, {
      decision: requiredText(formData, "decision"),
      ...(comment !== undefined ? { comment } : {}),
      ...(approvedAmountPaise !== undefined ? { approvedAmountPaise } : {}),
      version: intValue(formData, "version"),
    });
    if (result.ok) {
      revalidatePath("/requests");
      revalidatePath(`/requests/${id}`);
    }
    return result;
  });
}

export async function cancelRequestAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const result = await cancelRequestCore(ctx, id, {
      reason: requiredText(formData, "reason"),
      version: intValue(formData, "version"),
    });
    if (result.ok) {
      revalidatePath("/requests");
      revalidatePath(`/requests/${id}`);
    }
    return result;
  });
}
