"use server";

import { randomUUID } from "node:crypto";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { mapError } from "@/server/platform/errors";
import { getTargetPrisma } from "@/server/platform/runtime";
import {
  webLoginActionCore,
  webLogoutActionCore,
} from "@/server/web/actions-core";
import {
  WEB_DEVICE_COOKIE,
  WEB_SESSION_COOKIE,
} from "@/server/web/session-core";
import { textValue, toFormError } from "./shared";
import type { FormState } from "./types";

export async function loginAction(
  _previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  const requestId = randomUUID();
  try {
    const cookieStore = await cookies();
    const headerStore = await headers();
    let deviceId = cookieStore.get(WEB_DEVICE_COOKIE)?.value;
    if (!deviceId) {
      deviceId = `web-${randomUUID()}`;
      cookieStore.set(WEB_DEVICE_COOKIE, deviceId, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
        maxAge: 60 * 60 * 24 * 365,
      });
    }
    const forwarded = headerStore.get("x-forwarded-for");
    const firstForwarded = forwarded?.split(",")[0]?.trim();
    const ip =
      firstForwarded ??
      headerStore.get("x-real-ip")?.trim() ??
      "unknown";
    const result = await webLoginActionCore(
      getTargetPrisma(),
      {
        identifier: textValue(formData, "identifier"),
        password: textValue(formData, "password"),
      },
      { requestId, ip, deviceId, deviceName: "Web browser" },
    );
    if (!result.ok) {
      return { status: "error", requestId, error: result.error };
    }
    cookieStore.set(WEB_SESSION_COOKIE, result.data.tokens.accessToken, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production",
      maxAge: result.data.tokens.expiresIn,
    });
    revalidatePath("/", "layout");
  } catch (error) {
    return { status: "error", requestId, error: toFormError(mapError(error)) };
  }
  const next = textValue(formData, "next").trim();
  const destination =
    next.startsWith("/") && !next.startsWith("//") ? next : "/settings";
  redirect(destination);
}

export async function logoutAction(): Promise<void> {
  const requestId = randomUUID();
  const cookieStore = await cookies();
  const token = cookieStore.get(WEB_SESSION_COOKIE)?.value;
  try {
    if (token) {
      const headerStore = await headers();
      const forwarded = headerStore.get("x-forwarded-for");
      const firstForwarded = forwarded?.split(",")[0]?.trim();
      const ip =
        firstForwarded ??
        headerStore.get("x-real-ip")?.trim() ??
        "unknown";
      await webLogoutActionCore(getTargetPrisma(), token, { requestId, ip });
    }
  } catch {
    // The cookie is cleared below even if the session was already invalid.
  }
  cookieStore.delete(WEB_SESSION_COOKIE);
  revalidatePath("/", "layout");
  redirect("/login");
}
