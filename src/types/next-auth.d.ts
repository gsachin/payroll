import { DefaultSession } from "next-auth";
import {  Role  } from "@/generated/prisma/enums";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: Role;
      organizationId?: string | null;
    } & DefaultSession["user"];
  }

  interface User {
    role: Role;
    organizationId?: string | null;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: Role;
    organizationId?: string | null;
  }
}
