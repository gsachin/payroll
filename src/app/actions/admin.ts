"use server";

import { revalidatePath } from "next/cache";

import { DomainError } from "@/server/platform/errors";
import {
  createLeaveTypeCore,
  createPolicyVersionCore,
  updateLeaveTypeCore,
} from "@/server/web/actions-core";
import {
  checkboxValue,
  optionalRawText,
  optionalText,
  requiredText,
  runAction,
} from "./shared";
import type { FormState } from "./types";

function parseDaysValue(formData: FormData, key: string): number {
  const raw = requiredText(formData, key);
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    throw new DomainError(
      "VALIDATION_FAILED",
      `${key} must be a number with at most two decimal places.`,
      {
        fields: [
          {
            path: key,
            code: "INVALID",
            message: `${key} must be a number with at most two decimal places.`,
          },
        ],
      },
    );
  }
  return Number(raw);
}

function parseRulesObject(formData: FormData, key: string): Record<string, unknown> {
  const raw = requiredText(formData, key);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new DomainError("VALIDATION_FAILED", `${key} must be valid JSON.`, {
      fields: [
        { path: key, code: "INVALID", message: `${key} must be valid JSON.` },
      ],
    });
  }
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    Array.isArray(parsed)
  ) {
    throw new DomainError("VALIDATION_FAILED", `${key} must be a JSON object.`, {
      fields: [
        {
          path: key,
          code: "INVALID",
          message: `${key} must be a JSON object.`,
        },
      ],
    });
  }
  return parsed as Record<string, unknown>;
}

export async function createLeaveTypeAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const result = await createLeaveTypeCore(ctx, {
      code: requiredText(formData, "code"),
      name: requiredText(formData, "name"),
      paid: checkboxValue(formData, "paid"),
      billable: checkboxValue(formData, "billable"),
      annualDays: parseDaysValue(formData, "annualDays"),
      active: checkboxValue(formData, "active"),
    });
    if (result.ok) {
      revalidatePath("/leave-types");
      revalidatePath("/me/leave");
    }
    return result;
  });
}

export async function updateLeaveTypeAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const result = await updateLeaveTypeCore(ctx, id, {
      code: requiredText(formData, "code"),
      name: requiredText(formData, "name"),
      paid: checkboxValue(formData, "paid"),
      billable: checkboxValue(formData, "billable"),
      annualDays: parseDaysValue(formData, "annualDays"),
      active: checkboxValue(formData, "active"),
    });
    if (result.ok) {
      revalidatePath("/leave-types");
      revalidatePath("/me/leave");
    }
    return result;
  });
}

export async function createPolicyVersionAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const projectId = optionalText(formData, "projectId");
    const pin = optionalRawText(formData, "pin");
    const result = await createPolicyVersionCore(
      ctx,
      {
        ...(projectId !== undefined ? { projectId } : {}),
        effectiveFrom: requiredText(formData, "effectiveFrom"),
        rules: parseRulesObject(formData, "rules"),
      },
      pin,
    );
    if (result.ok) {
      revalidatePath("/policy");
      revalidatePath("/invoices");
    }
    return result;
  });
}
