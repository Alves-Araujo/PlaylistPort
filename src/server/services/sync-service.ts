import { z } from "zod";
import { AppError } from "@/domain/errors";
import { formatTrackLabel, type NormalizedTrack } from "@/domain/music";
import { PLATFORMS, platformName } from "@/domain/platform";
import type { SyncDetailDto, SyncSummaryDto } from "@/lib/api-types";
import { getEnv } from "@/lib/env";
import { getPrisma } from "../db";
import { enqueueSyncRun } from "../jobs/queue";
import { createAdapterForConnection } from "../platforms/registry";
import { getActiveConnection } from "./connection-service";
import { toSyncEventDto, toSyncRunDto, toSyncSummaryDto } from "./dto";

const platform = z.enum(PLATFORMS);

export function createSyncSchema() {
  const env = getEnv();
  return z
    .object({
      platformA: platform,
      playlistAId: z.string().min(1),
      platformB: platform,
      target: z.discriminatedUnion("mode", [
        z.object({
          mode: z.literal("NEW"),
          name: z.string().trim().min(1).max(150),
          description: z.string().trim().max(1000).nullish(),
          visibility: z.enum(["PUBLIC", "UNLISTED", "PRIVATE"]),
        }),
        z.object({ mode: z.literal("EXISTING"), playlistId: z.string().min(1) }),
      ]),
      direction: z.enum(["BIDIRECTIONAL", "A_TO_B", "B_TO_A"]).default("BIDIRECTIONAL"),
      propagateRemovals: z.boolean().default(true),
      intervalMinutes: z.number().int().min(env.SYNC_MIN_INTERVAL_MINUTES).max(24 * 60).default(env.SYNC_DEFAULT_INTERVAL_MINUTES),
    })
    .refine((v) => v.platformA !== v.platformB, { message: "Escolha duas plataformas diferentes.", path: ["platformB"] });
}

export function updateSyncSchema() {
  const env = getEnv();
  return z
    .object({
      name: z.string().trim().min(1).max(150),
      status: z.enum(["ACTIVE", "PAUSED"]),
      intervalMinutes: z.number().int().min(env.SYNC_MIN_INTERVAL_MINUTES).max(24 * 60),
      propagateRemovals: z.boolean(),
      direction: z.enum(["BIDIRECTIONAL", "A_TO_B", "B_TO_A"]),
    })
    .partial();
}

async function counts(syncIds: string[]): Promise<Map<string, { linked: number; unmatched: number }>> {
  const groups = await getPrisma().syncItem.groupBy({ by: ["syncId", "state"], where: { syncId: { in: syncIds } }, _count: { _all: true } });
  const result = new Map<string, { linked: number; unmatched: number }>();
  for (const id of syncIds) result.set(id, { linked: 0, unmatched: 0 });
  for (const g of groups) {
    const entry = result.get(g.syncId)!;
    if (g.state === "LINKED") entry.linked += g._count._all;
    if (g.state === "UNMATCHED" || g.state === "PENDING_MATCH") entry.unmatched += g._count._all;
  }
  return result;
}

export async function createSync(userId: string, input: z.infer<ReturnType<typeof createSyncSchema>>): Promise<SyncSummaryDto> {
  const prisma = getPrisma();
  const [connectionA, connectionB] = await Promise.all([
    getActiveConnection(userId, input.platformA),
    getActiveConnection(userId, input.platformB),
  ]);
  const adapterA = await createAdapterForConnection(connectionA.id, { priority: "interactive" });
  const adapterB = await createAdapterForConnection(connectionB.id, { priority: "interactive" });

  const playlistA = await adapterA.getPlaylist(input.playlistAId);
  if (!playlistA.canReadItems || (input.direction !== "A_TO_B" && !playlistA.canEdit)) {
    throw new AppError({
      code: "FORBIDDEN",
      userMessage: `A sincronização exige uma playlist do ${platformName(input.platformA)} que você criou ou em que colabora.`,
    });
  }

  const duplicate = await prisma.playlistSync.findFirst({ where: { userId, playlistAId: playlistA.externalId, platformB: input.platformB } });
  if (duplicate) {
    throw new AppError({ code: "CONFLICT", userMessage: "Esta playlist já tem uma sincronização com essa plataforma.", details: { syncId: duplicate.id } });
  }

  const playlistB =
    input.target.mode === "EXISTING"
      ? await adapterB.getPlaylist(input.target.playlistId)
      : await adapterB.createPlaylist({ name: input.target.name, description: input.target.description, visibility: input.target.visibility });
  if (!playlistB.canEdit && input.direction !== "B_TO_A") {
    throw new AppError({ code: "FORBIDDEN", userMessage: "Você não pode editar essa playlist de destino." });
  }

  const sync = await prisma.playlistSync.create({
    data: {
      userId,
      name: playlistA.name,
      connectionAId: connectionA.id,
      platformA: input.platformA,
      playlistAId: playlistA.externalId,
      playlistAName: playlistA.name,
      connectionBId: connectionB.id,
      platformB: input.platformB,
      playlistBId: playlistB.externalId,
      playlistBName: playlistB.name,
      direction: input.direction,
      propagateRemovals: input.propagateRemovals,
      intervalMinutes: input.intervalMinutes,
      nextRunAt: new Date(),
    },
  });
  await enqueueSyncRun(sync.id);
  return toSyncSummaryDto(sync, { linked: 0, unmatched: 0 });
}

export async function listSyncs(userId: string): Promise<SyncSummaryDto[]> {
  const syncs = await getPrisma().playlistSync.findMany({ where: { userId }, orderBy: { createdAt: "desc" } });
  const byId = await counts(syncs.map((s) => s.id));
  return syncs.map((s) => toSyncSummaryDto(s, byId.get(s.id)!));
}

async function loadOwnedSync(userId: string, syncId: string) {
  const sync = await getPrisma().playlistSync.findFirst({ where: { id: syncId, userId }, include: { connectionA: { select: { isSandbox: true } } } });
  if (!sync) throw new AppError({ code: "NOT_FOUND", userMessage: "Sincronização não encontrada." });
  return sync;
}

export async function getSyncDetail(userId: string, syncId: string): Promise<SyncDetailDto> {
  const prisma = getPrisma();
  const sync = await loadOwnedSync(userId, syncId);
  const [events, runs, unmatched, countMap] = await Promise.all([
    prisma.syncEvent.findMany({ where: { syncId }, orderBy: { createdAt: "desc" }, take: 60 }),
    prisma.syncHistory.findMany({ where: { syncId }, orderBy: { startedAt: "desc" }, take: 15 }),
    prisma.syncItem.findMany({ where: { syncId, state: { in: ["UNMATCHED", "PENDING_MATCH"] } }, orderBy: { updatedAt: "desc" }, take: 50 }),
    counts([syncId]),
  ]);
  return {
    sync: { ...toSyncSummaryDto(sync, countMap.get(syncId)!), consecutiveFailures: sync.consecutiveFailures, isSandbox: sync.connectionA.isSandbox },
    events: events.map(toSyncEventDto),
    runs: runs.map(toSyncRunDto),
    unmatched: unmatched.map((item) => {
      const side = item.presentA ? "A" : "B";
      const track = (side === "A" ? item.trackA : item.trackB) as unknown as NormalizedTrack | null;
      return {
        id: item.id,
        side,
        label: track ? formatTrackLabel(track) : "Faixa desconhecida",
        attempts: item.matchAttempts,
        nextAttemptAt: item.nextMatchAttemptAt?.toISOString() ?? null,
      };
    }),
  };
}

export async function updateSync(userId: string, syncId: string, patch: z.infer<ReturnType<typeof updateSyncSchema>>): Promise<SyncSummaryDto> {
  const current = await loadOwnedSync(userId, syncId);
  const resuming = patch.status === "ACTIVE" && current.status !== "ACTIVE";
  const updated = await getPrisma().playlistSync.update({
    where: { id: syncId },
    data: {
      ...patch,
      ...(resuming ? { consecutiveFailures: 0, lastError: null, lastErrorCode: null, nextRunAt: new Date() } : {}),
      // Changing sync semantics invalidates change tokens; force a full comparison.
      ...(patch.direction || patch.propagateRemovals !== undefined ? { snapshotTokenA: null, snapshotTokenB: null } : {}),
    },
  });
  if (resuming) await enqueueSyncRun(syncId);
  const countMap = await counts([syncId]);
  return toSyncSummaryDto(updated, countMap.get(syncId)!);
}

export async function deleteSync(userId: string, syncId: string): Promise<void> {
  await loadOwnedSync(userId, syncId);
  await getPrisma().playlistSync.delete({ where: { id: syncId } });
}

export async function runSyncNow(userId: string, syncId: string): Promise<void> {
  const sync = await loadOwnedSync(userId, syncId);
  if (sync.status === "PAUSED") throw new AppError({ code: "CONFLICT", userMessage: "Retome a sincronização antes de executá-la." });
  await getPrisma().playlistSync.update({
    where: { id: syncId },
    data: { nextRunAt: new Date(), ...(sync.status === "ERROR" ? { status: "ACTIVE", consecutiveFailures: 0 } : {}) },
  });
  await enqueueSyncRun(syncId);
}
