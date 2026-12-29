"use server";

import { revalidatePath } from "next/cache";

import {
  setPinActionCore,
  updateOrganizationCore,
  updatePreferencesCore,
} from "@/server/web/actions-core";
import {
  checkboxValue,
  optionalText,
  requiredText,
  runAction,
} from "./shared";
import type { FormState } from "./types";

export async function updatePreferencesAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  const state = await runAction(async (ctx) => {
    const locale = requiredText(formData, "locale");
    const result = await updatePreferencesCore(ctx, {
      locale,
      notificationPrefs: { email: checkboxValue(formData, "notifyEmail") },
    });
    if (result.ok) {
      revalidatePath("/settings");
    }
    return result;
  });
  return state;
}

export async function updateOrganizationAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  const state = await runAction(async (ctx) => {
    const legalName = optionalText(formData, "legalName");
    const address = optionalText(formData, "address");
    const city = optionalText(formData, "city");
    const stateName = optionalText(formData, "state");
    const stateCode = optionalText(formData, "stateCode");
    const pinCode = optionalText(formData, "pinCode");
    const gstin = optionalText(formData, "gstin");
    const version = Number.parseInt(requiredText(formData, "version"), 10);
    const result = await updateOrganizationCore(ctx, {
      name: requiredText(formData, "name"),
      ...(legalName !== undefined ? { legalName } : {}),
      ...(address !== undefined ? { address } : {}),
      ...(city !== undefined ? { city } : {}),
      ...(stateName !== undefined ? { state: stateName } : {}),
      ...(stateCode !== undefined ? { stateCode } : {}),
      ...(pinCode !== undefined ? { pinCode } : {}),
      ...(gstin !== undefined ? { gstin } : {}),
      version,
    });
    if (result.ok) {
      revalidatePath("/settings");
    }
    return result;
  });
  return state;
}

export async function setPinAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  const state = await runAction(async (ctx) => {
    const result = await setPinActionCore(ctx, {
      password: requiredText(formData, "password"),
      pin: requiredText(formData, "pin"),
    });
    return result;
  });
  return state;
}
