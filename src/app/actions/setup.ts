"use server";

import { revalidatePath } from "next/cache";

import { DomainError } from "@/server/platform/errors";
import {
  createClientCore,
  createJobRoleCore,
  createPlacementCore,
  createProjectCore,
  updateClientCore,
  updateJobRoleCore,
  updatePlacementCore,
  updateProjectCore,
} from "@/server/web/actions-core";
import {
  checkboxValue,
  optionalPaiseValue,
  optionalText,
  requiredPaiseValue,
  requiredText,
  runAction,
  weeklyOffDaysValue,
} from "./shared";
import type { FormState } from "./types";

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

function clientFields(formData: FormData) {
  const gstin = optionalText(formData, "gstin");
  const contactName = optionalText(formData, "contactName");
  const contactMobile = optionalText(formData, "contactMobile");
  const status = optionalText(formData, "status");
  return {
    name: requiredText(formData, "name"),
    addressLine: requiredText(formData, "addressLine"),
    city: requiredText(formData, "city"),
    state: requiredText(formData, "state"),
    stateCode: requiredText(formData, "stateCode"),
    pinCode: requiredText(formData, "pinCode"),
    country: requiredText(formData, "country") || "IN",
    ...(gstin !== undefined ? { gstin } : {}),
    ...(contactName !== undefined ? { contactName } : {}),
    ...(contactMobile !== undefined ? { contactMobile } : {}),
    ...(status !== undefined ? { status } : {}),
  };
}

export async function createClientAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const result = await createClientCore(ctx, clientFields(formData));
    if (result.ok) revalidatePath("/clients");
    return result;
  });
}

export async function updateClientAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const result = await updateClientCore(ctx, id, {
      ...clientFields(formData),
      version: versionField(formData),
    });
    if (result.ok) revalidatePath("/clients");
    return result;
  });
}

function projectFields(formData: FormData) {
  const kind = requiredText(formData, "kind");
  const endDate = optionalText(formData, "endDate");
  const siteAddress = optionalText(formData, "siteAddress");
  const siteCity = optionalText(formData, "siteCity");
  const siteState = optionalText(formData, "siteState");
  const siteStateCode = optionalText(formData, "siteStateCode");
  const sitePinCode = optionalText(formData, "sitePinCode");
  const clientId =
    kind === "CLIENT" ? requiredText(formData, "clientId") : undefined;
  return {
    kind,
    ...(clientId !== undefined ? { clientId } : {}),
    name: requiredText(formData, "name"),
    status: requiredText(formData, "status"),
    startDate: requiredText(formData, "startDate"),
    ...(endDate !== undefined ? { endDate } : {}),
    ...(siteAddress !== undefined ? { siteAddress } : {}),
    ...(siteCity !== undefined ? { siteCity } : {}),
    ...(siteState !== undefined ? { siteState } : {}),
    ...(siteStateCode !== undefined ? { siteStateCode } : {}),
    ...(sitePinCode !== undefined ? { sitePinCode } : {}),
  };
}

export async function createProjectAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const result = await createProjectCore(ctx, projectFields(formData));
    if (result.ok) revalidatePath("/projects");
    return result;
  });
}

export async function updateProjectAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const result = await updateProjectCore(ctx, id, {
      ...projectFields(formData),
      version: versionField(formData),
    });
    if (result.ok) revalidatePath("/projects");
    return result;
  });
}

function jobRoleFields(formData: FormData) {
  return {
    code: requiredText(formData, "code"),
    name: requiredText(formData, "name"),
    billRatePaise: requiredPaiseValue(formData, "billRateRupees"),
    costRatePaise: requiredPaiseValue(formData, "costRateRupees"),
    nightAllowancePaise: requiredPaiseValue(formData, "nightAllowanceRupees"),
    otherAllowancePaise: requiredPaiseValue(formData, "otherAllowanceRupees"),
    active: checkboxValue(formData, "active"),
  };
}

export async function createJobRoleAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const result = await createJobRoleCore(ctx, jobRoleFields(formData));
    if (result.ok) revalidatePath("/roles");
    return result;
  });
}

export async function updateJobRoleAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const result = await updateJobRoleCore(ctx, id, {
      ...jobRoleFields(formData),
      version: versionField(formData),
    });
    if (result.ok) revalidatePath("/roles");
    return result;
  });
}

function placementFields(formData: FormData) {
  const supervisorId = optionalText(formData, "supervisorId");
  const endDate = optionalText(formData, "endDate");
  const endReason = optionalText(formData, "endReason");
  const billRatePaise = optionalPaiseValue(formData, "billRateRupees");
  const costRatePaise = optionalPaiseValue(formData, "costRateRupees");
  const nightAllowancePaise = optionalPaiseValue(
    formData,
    "nightAllowanceRupees",
  );
  const otherAllowancePaise = optionalPaiseValue(
    formData,
    "otherAllowanceRupees",
  );
  return {
    employeeId: requiredText(formData, "employeeId"),
    projectId: requiredText(formData, "projectId"),
    jobRoleId: requiredText(formData, "jobRoleId"),
    ...(supervisorId !== undefined ? { supervisorId } : {}),
    startDate: requiredText(formData, "startDate"),
    ...(endDate !== undefined ? { endDate } : {}),
    ...(endReason !== undefined ? { endReason } : {}),
    ...(billRatePaise !== undefined ? { billRatePaise } : {}),
    ...(costRatePaise !== undefined ? { costRatePaise } : {}),
    ...(nightAllowancePaise !== undefined ? { nightAllowancePaise } : {}),
    ...(otherAllowancePaise !== undefined ? { otherAllowancePaise } : {}),
    defaultNightShift: checkboxValue(formData, "defaultNightShift"),
    weeklyOffDays: weeklyOffDaysValue(formData),
  };
}

export async function createPlacementAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const result = await createPlacementCore(ctx, placementFields(formData));
    if (result.ok) revalidatePath("/placements");
    return result;
  });
}

export async function updatePlacementAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const result = await updatePlacementCore(ctx, id, {
      ...placementFields(formData),
      version: versionField(formData),
    });
    if (result.ok) revalidatePath("/placements");
    return result;
  });
}
