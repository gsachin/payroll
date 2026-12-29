"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  adjustAdvanceCore,
  createAdjustmentCore,
  createRecoveryCore,
  draftPayRunCore,
  exitPersonCore,
  exportPayrollCore,
  finaliseSettlementCore,
  giveAdvanceCore,
  lockPayRunCore,
  payLineCore,
  paySettlementCore,
  reversePayLineCore,
  voidPayRunCore,
} from "@/server/web/actions-core";
import {
  checkboxValue,
  intValue,
  optionalRawText,
  optionalText,
  requiredPaiseValue,
  requiredText,
  runAction,
  signedPaiseValue,
} from "./shared";
import type { FormState } from "./types";

export async function exportPayrollAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const projectId = optionalText(formData, "projectId");
    const result = await exportPayrollCore(ctx, {
      month: requiredText(formData, "month"),
      ...(projectId !== undefined ? { projectId } : {}),
    });
    if (result.ok) {
      revalidatePath("/payroll");
    }
    return result;
  });
}

export async function draftPayRunAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  const result = await runAction(async (ctx) => {
    const result = await draftPayRunCore(ctx, {
      periodStart: requiredText(formData, "periodStart"),
      periodEnd: requiredText(formData, "periodEnd"),
    });
    if (result.ok) {
      revalidatePath("/payroll");
      revalidatePath(`/payroll/runs/${result.data.id}`);
    }
    return result;
  });
  if (result.status === "success") {
    redirect(`/payroll/runs/${encodeURIComponent(result.data.id)}`);
  }
  return result;
}

export async function lockPayRunAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const pin = optionalRawText(formData, "pin");
    const result = await lockPayRunCore(
      ctx,
      id,
      {
        version: intValue(formData, "version"),
        acknowledgeUnmarked: checkboxValue(formData, "acknowledgeUnmarked"),
      },
      pin,
    );
    if (result.ok) {
      revalidatePath("/payroll");
      revalidatePath(`/payroll/runs/${id}`);
    }
    return result;
  });
}

export async function voidPayRunAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const pin = optionalRawText(formData, "pin");
    const result = await voidPayRunCore(
      ctx,
      id,
      {
        reason: requiredText(formData, "reason"),
        version: intValue(formData, "version"),
      },
      pin,
    );
    if (result.ok) {
      revalidatePath("/payroll");
      revalidatePath(`/payroll/runs/${id}`);
    }
    return result;
  });
}

export async function payLineAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const runId = optionalText(formData, "runId");
    const pin = optionalRawText(formData, "pin");
    const result = await payLineCore(
      ctx,
      id,
      {
        paidOn: requiredText(formData, "paidOn"),
        reference: requiredText(formData, "reference"),
        version: intValue(formData, "version"),
      },
      pin,
    );
    if (result.ok) {
      revalidatePath("/payroll");
      if (runId) revalidatePath(`/payroll/runs/${runId}`);
    }
    return result;
  });
}

export async function reversePayLineAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const runId = optionalText(formData, "runId");
    const pin = optionalRawText(formData, "pin");
    const result = await reversePayLineCore(
      ctx,
      id,
      {
        reason: requiredText(formData, "reason"),
        version: intValue(formData, "version"),
      },
      pin,
    );
    if (result.ok) {
      revalidatePath("/payroll");
      if (runId) revalidatePath(`/payroll/runs/${runId}`);
    }
    return result;
  });
}

export async function createAdjustmentAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const pin = optionalRawText(formData, "pin");
    const result = await createAdjustmentCore(
      ctx,
      {
        employeeId: requiredText(formData, "employeeId"),
        amountPaise: signedPaiseValue(formData, "amount"),
        reason: requiredText(formData, "reason"),
      },
      pin,
    );
    if (result.ok) {
      revalidatePath("/payroll");
    }
    return result;
  });
}

export async function giveAdvanceAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const employeeIds = formData
      .getAll("employeeIds")
      .map(String)
      .filter((entry) => entry.length > 0);
    const note = optionalText(formData, "note");
    const projectId = optionalText(formData, "projectId");
    const pin = optionalRawText(formData, "pin");
    const result = await giveAdvanceCore(
      ctx,
      {
        employeeIds,
        amountPaise: requiredPaiseValue(formData, "amount"),
        givenOn: requiredText(formData, "givenOn"),
        ...(note !== undefined ? { note } : {}),
        ...(projectId !== undefined ? { projectId } : {}),
      },
      pin,
    );
    if (result.ok) {
      revalidatePath("/advances");
      revalidatePath("/me/advances");
    }
    return result;
  });
}

export async function adjustAdvanceAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const pin = optionalRawText(formData, "pin");
    const result = await adjustAdvanceCore(
      ctx,
      id,
      {
        deltaPaise: signedPaiseValue(formData, "deltaAmount"),
        note: requiredText(formData, "note"),
      },
      pin,
    );
    if (result.ok) {
      revalidatePath("/advances");
      revalidatePath("/me/advances");
    }
    return result;
  });
}

export async function createRecoveryAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const pin = optionalRawText(formData, "pin");
    const result = await createRecoveryCore(
      ctx,
      {
        employeeId: requiredText(formData, "employeeId"),
        category: requiredText(formData, "category"),
        amountPaise: requiredPaiseValue(formData, "amount"),
        effectiveDate: requiredText(formData, "effectiveDate"),
        reason: requiredText(formData, "reason"),
      },
      pin,
    );
    if (result.ok) {
      revalidatePath("/advances");
    }
    return result;
  });
}

export async function exitPersonAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  const result = await runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const pin = optionalRawText(formData, "pin");
    const note = optionalText(formData, "note");
    const result = await exitPersonCore(
      ctx,
      id,
      {
        lastWorkingDate: requiredText(formData, "lastWorkingDate"),
        reason: requiredText(formData, "reason"),
        ...(note !== undefined ? { note } : {}),
      },
      pin,
    );
    if (result.ok) {
      revalidatePath("/people");
      revalidatePath(`/people/${id}`);
      revalidatePath(`/people/${id}/exit`);
    }
    return result;
  });
  if (result.status === "success") {
    const id = requiredText(formData, "id");
    redirect(
      `/people/${encodeURIComponent(id)}/exit?settlementId=${encodeURIComponent(result.data.id)}`,
    );
  }
  return result;
}

export async function finaliseSettlementAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const personId = optionalText(formData, "personId");
    const pin = optionalRawText(formData, "pin");
    const result = await finaliseSettlementCore(
      ctx,
      id,
      {
        reason: requiredText(formData, "reason"),
        version: intValue(formData, "version"),
      },
      pin,
    );
    if (result.ok && personId) {
      revalidatePath(`/people/${personId}/exit`);
    }
    return result;
  });
}

export async function paySettlementAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const personId = optionalText(formData, "personId");
    const pin = optionalRawText(formData, "pin");
    const result = await paySettlementCore(
      ctx,
      id,
      {
        paidOn: requiredText(formData, "paidOn"),
        reference: requiredText(formData, "reference"),
        version: intValue(formData, "version"),
      },
      pin,
    );
    if (result.ok && personId) {
      revalidatePath(`/people/${personId}/exit`);
    }
    return result;
  });
}
