import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "erp_web_session";
const PROTECTED_PREFIXES = [
  "/settings",
  "/people",
  "/clients",
  "/projects",
  "/roles",
  "/placements",
];

export function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const hasSessionCookie = request.cookies.has(SESSION_COOKIE);
  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (isProtected && !hasSessionCookie) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (pathname === "/login" && hasSessionCookie) {
    return NextResponse.redirect(new URL("/settings", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/login",
    "/settings/:path*",
    "/people/:path*",
    "/clients/:path*",
    "/projects/:path*",
    "/roles/:path*",
    "/placements/:path*",
  ],
};
