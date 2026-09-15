import type { PrismaClient } from "@/generated/prisma/client";
import { PrismaMigrationStore } from "./prisma-migration-store";
import type { MigrationCounters } from "./types";

export function summarizeCountersFor(prisma: PrismaClient, jobId: string): Promise<MigrationCounters> {
  return new PrismaMigrationStore(prisma).summarize(jobId);
}
