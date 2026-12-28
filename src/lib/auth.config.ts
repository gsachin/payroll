import type { NextAuthConfig } from "next-auth";
import {  Role  } from "@/generated/prisma/enums";

export function getDashboardPath(role: Role | undefined) {
  switch (role) {
    case "SUPER_ADMIN":
      return "/dashboard/super-admin";
    case "ADMIN":
      return "/dashboard/admin";
    case "EMPLOYEE":
      return "/dashboard/employee";
    case "VIEW_ONLY_ADMIN":
      return "/dashboard/view-only";
    default:
      return "/login";
  }
}

export const authConfig = {
  session: { strategy: "jwt" },
  pages: {
    signIn: "/login",
  },
  providers: [],
  callbacks: {
    authorized({ auth, request }) {
      const { pathname } = request.nextUrl;
      const isLoggedIn = !!auth?.user;
      const role = auth?.user?.role as Role | undefined;

      const isAuthPage = pathname.startsWith("/login");
      const isDashboard = pathname.startsWith("/dashboard");

      if (isAuthPage && isLoggedIn && role) {
        return Response.redirect(new URL(getDashboardPath(role), request.nextUrl));
      }

      if (isDashboard && !isLoggedIn) {
        return false;
      }

      if (!role) {
        return false;
      }

      if (pathname.startsWith("/dashboard/super-admin") && role !== "SUPER_ADMIN") {
        return Response.redirect(new URL(getDashboardPath(role), request.nextUrl));
      }

      if (pathname.startsWith("/dashboard/admin") && role !== "ADMIN") {
        return Response.redirect(new URL(getDashboardPath(role), request.nextUrl));
      }

      if (pathname.startsWith("/dashboard/employee") && role !== "EMPLOYEE") {
        return Response.redirect(new URL(getDashboardPath(role), request.nextUrl));
      }

      if (pathname.startsWith("/dashboard/view-only") && role !== "VIEW_ONLY_ADMIN") {
        return Response.redirect(new URL(getDashboardPath(role), request.nextUrl));
      }

      return true;
    },
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id ?? token.sub ?? "";
        token.role = user.role as Role;
        token.organizationId = user.organizationId ?? null;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = (token.id as string | undefined) ?? token.sub ?? "";
        session.user.role = token.role as Role;
        session.user.organizationId = (token.organizationId as string | null | undefined) ?? null;
      }
      return session;
    },
  },
} satisfies NextAuthConfig;
