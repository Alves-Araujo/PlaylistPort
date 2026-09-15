import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import type { QuotaKey, QuotaStore } from "./quota-ledger";

/** Atomic quota accounting shared by every web and worker process. */
export class PrismaQuotaStore implements QuotaStore {
  constructor(private readonly prisma: PrismaClient) {}

  async tryConsume(key: QuotaKey, units: number, ceiling: number): Promise<boolean> {
    await this.prisma.$executeRaw`
      INSERT INTO "ApiQuotaUsage" ("id", "platform", "bucket", "day", "units", "updatedAt")
      VALUES (${randomUUID()}, ${key.platform}::"Platform", ${key.bucket}, ${key.day}, 0, NOW())
      ON CONFLICT ("platform", "bucket", "day") DO NOTHING`;
    const updated = await this.prisma.$executeRaw`
      UPDATE "ApiQuotaUsage"
      SET "units" = "units" + ${units}, "updatedAt" = NOW()
      WHERE "platform" = ${key.platform}::"Platform" AND "bucket" = ${key.bucket} AND "day" = ${key.day}
        AND "units" + ${units} <= ${ceiling}`;
    return updated > 0;
  }

  async exhaust(key: QuotaKey, limit: number): Promise<void> {
    await this.prisma.apiQuotaUsage.upsert({
      where: { platform_bucket_day: { platform: key.platform, bucket: key.bucket, day: key.day } },
      create: { platform: key.platform, bucket: key.bucket, day: key.day, units: limit },
      update: { units: limit },
    });
  }

  async getUsage(key: QuotaKey): Promise<number> {
    const row = await this.prisma.apiQuotaUsage.findUnique({
      where: { platform_bucket_day: { platform: key.platform, bucket: key.bucket, day: key.day } },
      select: { units: true },
    });
    return row?.units ?? 0;
  }
}
