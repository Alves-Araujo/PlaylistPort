import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

export function createPrismaClient(connectionString = process.env.DATABASE_URL): PrismaClient {
  if (!connectionString) throw new Error("DATABASE_URL is not set.");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

const globalForPrisma = globalThis as unknown as { __tunebridgePrisma?: PrismaClient };

/** Lazily created singleton (reused across hot reloads in development). */
export function getPrisma(): PrismaClient {
  if (!globalForPrisma.__tunebridgePrisma) globalForPrisma.__tunebridgePrisma = createPrismaClient();
  return globalForPrisma.__tunebridgePrisma;
}
