import type { NormalizedTrack } from "@/domain/music";
import { Prisma, type MigrationItem, type PrismaClient } from "@/generated/prisma/client";
import { chunk } from "@/lib/async";
import type {
  MigrationCounters,
  MigrationItemPatch,
  MigrationItemRecord,
  MigrationItemStatus,
  MigrationJobPatch,
  MigrationJobRecord,
  MigrationNotificationType,
  MigrationStore,
  StoredCandidate,
} from "./types";

function json(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

function nullableJson(value: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull | undefined {
  if (value === undefined) return undefined;
  return value === null ? Prisma.DbNull : json(value);
}

export function migrationItemFromRow(row: MigrationItem): MigrationItemRecord {
  return {
    id: row.id,
    position: row.position,
    sourceTrack: row.sourceTrack as unknown as NormalizedTrack,
    sourceAddedAt: row.sourceAddedAt,
    status: row.status,
    matchScore: row.matchScore,
    matchMethod: row.matchMethod,
    targetTrack: (row.targetTrack as unknown as NormalizedTrack | null) ?? null,
    targetItemRef: row.targetItemRef,
    candidates: (row.candidates as unknown as StoredCandidate[] | null) ?? null,
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    attempts: row.attempts,
  };
}

export class PrismaMigrationStore implements MigrationStore {
  constructor(private readonly prisma: PrismaClient) {}

  async getJob(jobId: string): Promise<MigrationJobRecord | null> {
    const job = await this.prisma.migrationJob.findUnique({ where: { id: jobId } });
    if (!job) return null;
    return {
      id: job.id,
      userId: job.userId,
      sourceConnectionId: job.sourceConnectionId,
      targetConnectionId: job.targetConnectionId,
      sourcePlatform: job.sourcePlatform,
      targetPlatform: job.targetPlatform,
      sourcePlaylistId: job.sourcePlaylistId,
      sourcePlaylistName: job.sourcePlaylistName,
      targetMode: job.targetMode,
      targetPlaylistId: job.targetPlaylistId,
      targetPlaylistName: job.targetPlaylistName,
      targetDescription: job.targetDescription,
      targetVisibility: job.targetVisibility,
      reviewMode: job.reviewMode,
      status: job.status,
      runCount: job.runCount,
      startedAt: job.startedAt,
    };
  }

  async updateJob(jobId: string, patch: MigrationJobPatch): Promise<void> {
    await this.prisma.migrationJob.update({ where: { id: jobId }, data: patch });
  }

  countItems(jobId: string): Promise<number> {
    return this.prisma.migrationItem.count({ where: { jobId } });
  }

  async createItems(jobId: string, items: Array<{ position: number; sourceTrack: NormalizedTrack; sourceAddedAt?: Date | null }>): Promise<void> {
    for (const batch of chunk(items, 500)) {
      await this.prisma.migrationItem.createMany({
        data: batch.map((item) => ({
          jobId,
          position: item.position,
          sourceExternalId: item.sourceTrack.externalId,
          sourceTrack: json(item.sourceTrack),
          sourceAddedAt: item.sourceAddedAt ?? null,
        })),
        skipDuplicates: true,
      });
    }
  }

  async listItems(jobId: string, statuses: MigrationItemStatus[], limit: number): Promise<MigrationItemRecord[]> {
    const rows = await this.prisma.migrationItem.findMany({
      where: { jobId, status: { in: statuses } },
      orderBy: { position: "asc" },
      take: limit,
    });
    return rows.map(migrationItemFromRow);
  }

  async updateItem(itemId: string, patch: MigrationItemPatch): Promise<void> {
    const { targetTrack, candidates, ...rest } = patch;
    await this.prisma.migrationItem.update({
      where: { id: itemId },
      data: { ...rest, targetTrack: nullableJson(targetTrack), candidates: nullableJson(candidates) },
    });
  }

  async summarize(jobId: string): Promise<MigrationCounters> {
    const [groups, alternatives] = await Promise.all([
      this.prisma.migrationItem.groupBy({ by: ["status"], where: { jobId }, _count: { _all: true } }),
      this.prisma.migrationItem.count({
        where: {
          jobId,
          status: "ADDED",
          OR: [{ matchMethod: { in: ["USER", "AI"] } }, { matchScore: { lt: 90 } }, { matchScore: null }],
        },
      }),
    ]);
    const count = (status: MigrationItemStatus) => groups.find((g) => g.status === status)?._count._all ?? 0;
    const total = groups.reduce((sum, g) => sum + g._count._all, 0);
    return {
      totalTracks: total,
      processedTracks: total - count("PENDING") - count("MATCHED"),
      addedTracks: count("ADDED") - alternatives,
      alternativeMatches: alternatives,
      alreadyPresent: count("ALREADY_PRESENT"),
      needsReview: count("NEEDS_REVIEW"),
      notFound: count("NOT_FOUND"),
      skipped: count("SKIPPED"),
      failed: count("FAILED"),
    };
  }

  async notify(input: { userId: string; type: MigrationNotificationType; title: string; body: string; href: string }): Promise<void> {
    await this.prisma.notification.create({ data: input });
  }
}
