import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { getTargetPrisma } from "@/server/platform/runtime";
import {
  resolveWebSession,
  WEB_SESSION_COOKIE,
} from "@/server/web/session-core";

export default async function HomePage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(WEB_SESSION_COOKIE)?.value;
  const session = token
    ? await resolveWebSession(getTargetPrisma(), token)
    : null;
  redirect(session ? "/settings" : "/login");
}
