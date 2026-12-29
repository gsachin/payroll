"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  correctDayCore,
  exportAttendanceCore,
  markAttendanceCore,
  saveTimesheetCore,
} from "@/server/web/actions-core";
import type { TimesheetDto } from "@/server/domain/timesheets/timesheetService";
import {
  checkboxValue,
  intValue,
  optionalRawText,
  optionalText,
  requiredText,
  runAction,
} from "./shared";
import type { FormState } from "./types";

export async function markAttendanceAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const placementIds = formData.getAll("placementId").map(String);
    const statuses = formData.getAll("status").map(String);
    const nightShifts = formData.getAll("isNightShift").map(String);
    const versions = formData.getAll("baseVersion").map(String);
    const rows = placementIds.map((placementId, index) => {
      const rawVersion = versions[index] ?? "";
      const baseVersion = /^\d+$/.test(rawVersion)
        ? Number.parseInt(rawVersion, 10)
        : -1;
      return {
        placementId,
        status: statuses[index] ?? "",
        isNightShift: nightShifts[index] === "true",
        baseVersion,
      };
    });
    const pin = optionalRawText(formData, "pin");
    const result = await markAttendanceCore(
      ctx,
      {
        projectId: requiredText(formData, "projectId"),
        date: requiredText(formData, "date"),
        source: "WEB",
        rows,
      },
      pin,
    );
    if (result.ok) {
      revalidatePath("/attendance");
    }
    return result;
  });
}

export async function correctDayAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const id = requiredText(formData, "id");
    const pin = optionalRawText(formData, "pin");
    const result = await correctDayCore(
      ctx,
      id,
      {
        status: requiredText(formData, "status"),
        isNightShift: requiredText(formData, "isNightShift") === "true",
        reason: requiredText(formData, "reason"),
        version: intValue(formData, "version"),
      },
      pin,
    );
    if (result.ok) {
      revalidatePath("/attendance");
      revalidatePath(`/attendance/days/${id}`);
    }
    return result;
  });
}

export async function exportAttendanceAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(async (ctx) => {
    const projectId = optionalText(formData, "projectId");
    const result = await exportAttendanceCore(ctx, {
      month: requiredText(formData, "month"),
      ...(projectId !== undefined ? { projectId } : {}),
    });
    if (result.ok) {
      revalidatePath("/attendance/report");
    }
    return result;
  });
}

export async function saveTimesheetAction(
  _previousState: FormState<TimesheetDto>,
  formData: FormData,
): Promise<FormState<TimesheetDto>> {
  const result = await runAction(async (ctx) => {
    const workDates = formData.getAll("workDate").map(String);
    const statuses = formData.getAll("status").map(String);
    const placementIds = formData.getAll("placementId").map(String);
    const notes = formData.getAll("note").map(String);
    const days = workDates
      .map((workDate, index) => {
        const placementId = (placementIds[index] ?? "").trim();
        const note = (notes[index] ?? "").trim();
        return {
          workDate,
          status: statuses[index] ?? "",
          ...(placementId.length > 0 ? { placementId } : {}),
          ...(note.length > 0 ? { note } : {}),
        };
      })
      .filter((day) => day.workDate.trim().length > 0);
    return saveTimesheetCore(ctx, {
      weekStart: requiredText(formData, "weekStart"),
      days,
      submit: checkboxValue(formData, "submit"),
      version: intValue(formData, "version"),
    });
  });
  if (result.status === "success") {
    revalidatePath("/me/timesheet");
    redirect(`/me/timesheet?id=${encodeURIComponent(result.data.id)}`);
  }
  return result;
}
