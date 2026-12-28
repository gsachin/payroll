import { PrismaPg } from "@prisma/adapter-pg";
import {
  Prisma,
  PrismaClient,
} from "../../generated/prisma-target/client";

export type TargetPrismaClient = PrismaClient;
export type DbClient = Prisma.TransactionClient;

export function createTargetPrisma(connectionString?: string): PrismaClient {
  const url = connectionString ?? process.env.TARGET_DATABASE_URL;
  if (!url) {
    throw new Error(
      "TARGET_DATABASE_URL is required to create the target PostgreSQL client",
    );
  }
  const adapter = new PrismaPg({ connectionString: url });
  return new PrismaClient({ adapter });
}
