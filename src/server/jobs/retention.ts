import type { PrismaClient } from "@/generated/prisma/client";
import { logEvent } from "@/lib/logger";
import { addDays } from "@/lib/time";

/**
 * Enforces data minimization:
 * - YouTube API Services policies: authorized data is kept at most 30 days (configurable lower).
 * - Operational data (events, notifications, sessions) is pruned on a rolling basis.
 */
export async function runDataRetention(prisma: PrismaClient, retentionDays: number, now = new Date()) {
  const cutoff = addDays(now, -retentionDays);
  const longCutoff = addDays(now, -90);

  const results = {
    youtubeTracks: (await prisma.track.deleteMany({ where: { platform: "YOUTUBE", fetchedAt: { lt: cutoff } } })).count,
    expiredMappings: (await prisma.trackMapping.deleteMany({ where: { expiresAt: { lt: now } } })).count,
    playlistCache: (await prisma.playlist.deleteMany({ where: { fetchedAt: { lt: cutoff } } })).count,
    migrationItems: (
      await prisma.migrationItem.deleteMany({
        where: {
          job: {
            completedAt: { lt: cutoff },
            status: { in: ["COMPLETED", "FAILED", "CANCELLED"] },
            OR: [{ sourcePlatform: "YOUTUBE" }, { targetPlatform: "YOUTUBE" }],
          },
        },
      })
    ).count,
    syncEvents: (await prisma.syncEvent.deleteMany({ where: { createdAt: { lt: cutoff }, status: { not: "PENDING" } } })).count,
    syncHistory: (await prisma.syncHistory.deleteMany({ where: { startedAt: { lt: longCutoff } } })).count,
    sessions: (await prisma.session.deleteMany({ where: { expiresAt: { lt: now } } })).count,
    notifications: (await prisma.notification.deleteMany({ where: { createdAt: { lt: longCutoff } } })).count,
    quotaRows: (await prisma.apiQuotaUsage.deleteMany({ where: { updatedAt: { lt: addDays(now, -7) } } })).count,
  };

  logEvent("retention.completed", { retentionDays, ...results });
  return results;
}
