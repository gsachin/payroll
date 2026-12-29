"use server";

import { revalidatePath } from "next/cache";

import {
  archivePersonCore,
  commitImportActionCore,
  createPersonCore,
  deleteTestPersonCore,
  updatePersonCore,
  uploadImportActionCore,
} from "@/server/web/actions-core";
import { DomainError } from "@/server/platform/errors";
import {
  optionalRawText,
  optionalText,
  requiredText,
  runAction,
} from "./shared";
import type { FormState, ImportPreviewView, UploadImportData } from "./types";

function versionField(formData: FormData): number {
  const raw = requiredText(formData, "version");
  if (!/^\d+$/.test(raw)) {
    throw new DomainError("VALIDATION_FAILED", "version must be an integer.", {
      fields: [
        { path: "version", code: "INVALID", message: "version must be an integer." },
      ],
    });
  }
  return Number.parseInt(raw, 10);
}

export async function createPersonAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const email = optionalText(formData, "email");
    const mobile = optionalText(formData, "mobile");
    const bankAccountName = optionalText(formData, "bankAccountName");
    const bankAccountNumber = optionalText(formData, "bankAccountNumber");
    const bankIfsc = optionalText(formData, "bankIfsc");
    const idNumber = optionalText(formData, "idNumber");
    const address = optionalText(formData, "address");
    const result = await createPersonCore(ctx, {
      fullName: requiredText(formData, "fullName"),
      role: requiredText(formData, "role"),
      joinedOn: requiredText(formData, "joinedOn"),
      ...(email !== undefined ? { email } : {}),
      ...(mobile !== undefined ? { mobile } : {}),
      ...(bankAccountName !== undefined ? { bankAccountName } : {}),
      ...(bankAccountNumber !== undefined ? { bankAccountNumber } : {}),
      ...(bankIfsc !== undefined ? { bankIfsc } : {}),
      ...(idNumber !== undefined ? { idNumber } : {}),
      ...(address !== undefined ? { address } : {}),
    });
    if (result.ok) {
      revalidatePath("/people");
    }
    return result;
  });
}

export async function updatePersonAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const email = optionalText(formData, "email");
    const mobile = optionalText(formData, "mobile");
    const pin = optionalRawText(formData, "pin");
    const result = await updatePersonCore(
      ctx,
      id,
      {
        fullName: requiredText(formData, "fullName"),
        role: requiredText(formData, "role"),
        ...(email !== undefined ? { email } : {}),
        ...(mobile !== undefined ? { mobile } : {}),
        version: versionField(formData),
      },
      pin,
    );
    if (result.ok) {
      revalidatePath("/people");
      revalidatePath(`/people/${id}`);
    }
    return result;
  });
}

export async function archivePersonAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const pin = optionalRawText(formData, "pin");
    const result = await archivePersonCore(
      ctx,
      id,
      {
        reason: requiredText(formData, "reason"),
        version: versionField(formData),
      },
      pin,
    );
    if (result.ok) {
      revalidatePath("/people");
      revalidatePath(`/people/${id}`);
    }
    return result;
  });
}

export async function deleteTestPersonAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const pin = optionalRawText(formData, "pin");
    const result = await deleteTestPersonCore(ctx, id, pin);
    if (result.ok) {
      revalidatePath("/people");
    }
    return result;
  });
}

export async function uploadImportAction(
  _previousState: FormState<UploadImportData>,
  formData: FormData,
): Promise<FormState<UploadImportData>> {
  return runAction(async (ctx) => {
    const entry = formData.get("file");
    if (!(entry instanceof File) || entry.size === 0) {
      throw new DomainError("VALIDATION_FAILED", "Choose a CSV or XLSX file.", {
        fields: [
          { path: "file", code: "REQUIRED", message: "Choose a CSV or XLSX file." },
        ],
      });
    }
    const fileType =
      entry.type.length > 0
        ? entry.type
        : entry.name.toLowerCase().endsWith(".csv")
          ? "text/csv"
          : "";
    const bytes = new Uint8Array(await entry.arrayBuffer());
    return uploadImportActionCore(ctx, {
      fileName: entry.name,
      contentType: fileType,
      bytes,
    });
  });
}

export async function commitImportAction(
  _previousState: FormState<ImportPreviewView>,
  formData: FormData,
): Promise<FormState<ImportPreviewView>> {
  return runAction(async (ctx) => {
    const batchId = requiredText(formData, "batchId");
    const result = await commitImportActionCore(ctx, batchId);
    if (result.ok) {
      revalidatePath("/people");
    }
    return result;
  });
}
