import { toAppError } from "@/domain/errors";
import { platformName } from "@/domain/platform";
import type { PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "@/lib/env";
import { logEvent } from "@/lib/logger";
import { createAiDisambiguator } from "../ai/disambiguator";
import { getPrisma } from "../db";
import { PrismaMappingCache } from "../matching/prisma-mapping-cache";
import { TrackMatcher } from "../matching/track-matcher";
import { MigrationRunner, type MatchPreferences } from "../migration/migration-runner";
import { PrismaMigrationStore } from "../migration/prisma-migration-store";
import { createAdapterForConnection } from "../platforms/registry";
import { PrismaSyncStore } from "../sync/prisma-sync-store";
import { SyncEngine } from "../sync/sync-engine";
import { enqueueMigration, enqueueSyncRun } from "./queue";

function createMatcher(prisma: PrismaClient): TrackMatcher {
  const env = getEnv();
  return new TrackMatcher({ cache: new PrismaMappingCache(prisma, env.DATA_RETENTION_DAYS), ai: createAiDisambiguator(env) });
}

async function matchPreferences(prisma: PrismaClient, userId: string): Promise<MatchPreferences> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { autoAcceptThreshold: true, aiAssistEnabled: true } });
  return { thresholds: { autoAccept: user?.autoAcceptThreshold ?? 75 }, allowAi: user?.aiAssistEnabled ?? false };
}

export async function processMigrationJob(jobId: string): Promise<string> {
  const prisma = getPrisma();
  const runner = new MigrationRunner({
    store: new PrismaMigrationStore(prisma),
    matcher: createMatcher(prisma),
    getAdapter: (connectionId) => createAdapterForConnection(connectionId, { priority: "background", prisma }),
    getMatchPreferences: (userId) => matchPreferences(prisma, userId),
  });
  const outcome = await runner.run(jobId);
  if (outcome.status === "WAITING_QUOTA") await enqueueMigration(jobId, outcome.resumeAt);
  if (outcome.status === "RETRY") await enqueueMigration(jobId, outcome.retryAt);
  return outcome.status;
}

async function notifySyncError(prisma: PrismaClient, syncId: string): Promise<void> {
  const sync = await prisma.playlistSync.findUnique({ where: { id: syncId } });
  if (!sync || sync.status !== "ERROR") return;
  await prisma.notification.create({
    data: {
      userId: sync.userId,
      type: "SYNC_ERROR",
      title: "A sincronização precisa de atenção",
      body: `“${sync.name}” (${platformName(sync.platformA)} ↔ ${platformName(sync.platformB)}): ${sync.lastError ?? "ocorreu um erro."}`,
      href: `/syncs/${sync.id}`,
    },
  });
}

export async function processSyncRun(syncId: string): Promise<string> {
  const prisma = getPrisma();
  const sync = await prisma.playlistSync.findUnique({ where: { id: syncId } });
  if (!sync || sync.status !== "ACTIVE") return "SKIPPED";

  let adapters;
  try {
    adapters = {
      A: await createAdapterForConnection(sync.connectionAId, { priority: "background", prisma }),
      B: await createAdapterForConnection(sync.connectionBId, { priority: "background", prisma }),
    };
  } catch (caught) {
    const error = toAppError(caught);
    await prisma.playlistSync.update({
      where: { id: syncId },
      data: { status: "ERROR", lastErrorCode: error.code, lastError: error.userMessage, consecutiveFailures: { increment: 1 } },
    });
    await notifySyncError(prisma, syncId);
    return "FAILED";
  }

  const engine = new SyncEngine({
    store: new PrismaSyncStore(prisma),
    adapters,
    matcher: createMatcher(prisma),
    matchPreferences: await matchPreferences(prisma, sync.userId),
  });
  const outcome = await engine.runCycle(syncId);
  if (outcome.status === "FAILED") await notifySyncError(prisma, syncId);
  return outcome.status;
}

/** Enqueues syncs that are due. Idempotent thanks to stately queues. */
export async function scheduleDueSyncs(now = new Date()): Promise<number> {
  const due = await getPrisma().playlistSync.findMany({
    where: { status: "ACTIVE", nextRunAt: { lte: now } },
    select: { id: true },
    orderBy: { nextRunAt: "asc" },
    take: 500,
  });
  for (const sync of due) await enqueueSyncRun(sync.id);
  return due.length;
}

/**
 * Safety net: re-enqueues migrations whose queue job was lost (e.g. enqueue failure or a
 * worker killed mid-run). The runner is re-entrant, so a spurious re-run is harmless.
 */
export async function recoverStalledMigrations(now = new Date()): Promise<number> {
  const stalled = await getPrisma().migrationJob.findMany({
    where: {
      OR: [
        { status: "QUEUED", updatedAt: { lt: new Date(now.getTime() - 5 * 60_000) }, OR: [{ resumeAt: null }, { resumeAt: { lte: now } }] },
        { status: "WAITING_QUOTA", resumeAt: { lte: new Date(now.getTime() - 5 * 60_000) } },
        { status: "RUNNING", updatedAt: { lt: new Date(now.getTime() - 30 * 60_000) } },
      ],
    },
    select: { id: true },
    take: 200,
  });
  for (const job of stalled) await enqueueMigration(job.id);
  if (stalled.length > 0) logEvent("migration.paused", { recovered: stalled.length }, "warn");
  return stalled.length;
}
