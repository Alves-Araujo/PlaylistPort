import type { NormalizedTrack } from "@/domain/music";
import { Prisma, type PrismaClient, type SyncEvent, type SyncItem } from "@/generated/prisma/client";
import type {
  BeginOperationInput,
  LedgerEntry,
  LedgerEntryData,
  RecordEventInput,
  SyncConfig,
  SyncOperation,
  SyncRunResult,
  SyncStatePatch,
  SyncStore,
} from "./types";

function trackJson(track: NormalizedTrack | null | undefined): Prisma.InputJsonValue | typeof Prisma.DbNull | undefined {
  if (track === undefined) return undefined;
  return track === null ? Prisma.DbNull : (track as unknown as Prisma.InputJsonValue);
}

function entryFromRow(row: SyncItem): LedgerEntry {
  return {
    id: row.id,
    state: row.state,
    origin: row.origin,
    keyA: row.keyA,
    refA: row.refA,
    presentA: row.presentA,
    trackA: (row.trackA as unknown as NormalizedTrack | null) ?? null,
    keyB: row.keyB,
    refB: row.refB,
    presentB: row.presentB,
    trackB: (row.trackB as unknown as NormalizedTrack | null) ?? null,
    generation: row.generation,
    matchScore: row.matchScore,
    matchAttempts: row.matchAttempts,
    nextMatchAttemptAt: row.nextMatchAttemptAt,
  };
}

function entryData(data: Partial<LedgerEntryData>) {
  const { trackA, trackB, ...rest } = data;
  return { ...rest, trackA: trackJson(trackA), trackB: trackJson(trackB) };
}

function operationFromRow(row: SyncEvent): SyncOperation {
  return {
    id: row.id,
    idempotencyKey: row.idempotencyKey ?? "",
    type: row.type === "REMOVE" ? "REMOVE" : "ADD",
    side: row.side ?? "A",
    syncItemId: row.syncItemId ?? "",
    targetKey: row.targetKey,
    status: row.status === "SKIPPED" ? "ABANDONED" : row.status,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "P2002";
}

export class PrismaSyncStore implements SyncStore {
  constructor(private readonly prisma: PrismaClient) {}

  async getSync(syncId: string): Promise<SyncConfig | null> {
    const sync = await this.prisma.playlistSync.findUnique({ where: { id: syncId } });
    if (!sync) return null;
    return {
      id: sync.id,
      userId: sync.userId,
      status: sync.status,
      direction: sync.direction,
      propagateRemovals: sync.propagateRemovals,
      intervalMinutes: sync.intervalMinutes,
      platformA: sync.platformA,
      playlistAId: sync.playlistAId,
      platformB: sync.platformB,
      playlistBId: sync.playlistBId,
      snapshotTokenA: sync.snapshotTokenA,
      snapshotTokenB: sync.snapshotTokenB,
      lastSyncedAt: sync.lastSyncedAt,
      consecutiveFailures: sync.consecutiveFailures,
    };
  }

  async listLedger(syncId: string): Promise<LedgerEntry[]> {
    const rows = await this.prisma.syncItem.findMany({ where: { syncId }, orderBy: { createdAt: "asc" } });
    return rows.map(entryFromRow);
  }

  async createEntry(syncId: string, data: LedgerEntryData): Promise<LedgerEntry> {
    const row = await this.prisma.syncItem.create({ data: { syncId, ...entryData(data) } as Prisma.SyncItemUncheckedCreateInput });
    return entryFromRow(row);
  }

  async updateEntry(entryId: string, patch: Partial<LedgerEntryData>): Promise<LedgerEntry> {
    const row = await this.prisma.syncItem.update({ where: { id: entryId }, data: entryData(patch) });
    return entryFromRow(row);
  }

  async listPendingOperations(syncId: string): Promise<SyncOperation[]> {
    const rows = await this.prisma.syncEvent.findMany({
      where: { syncId, status: "PENDING", idempotencyKey: { not: null } },
      orderBy: { createdAt: "asc" },
    });
    return rows.map(operationFromRow);
  }

  async beginOperation(input: BeginOperationInput): Promise<SyncOperation | null> {
    try {
      const row = await this.prisma.syncEvent.create({
        data: {
          syncId: input.syncId,
          historyId: input.runId,
          type: input.type,
          status: "PENDING",
          actor: "SYSTEM",
          side: input.side,
          idempotencyKey: input.idempotencyKey,
          syncItemId: input.syncItemId,
          targetKey: input.targetKey,
          trackLabel: input.trackLabel,
        },
      });
      return operationFromRow(row);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // Same idempotency key: only FAILED/ABANDONED operations may be attempted again.
      const reopened = await this.prisma.syncEvent.updateManyAndReturn({
        where: { idempotencyKey: input.idempotencyKey, status: { in: ["FAILED", "ABANDONED"] } },
        data: { status: "PENDING", historyId: input.runId, targetKey: input.targetKey, errorCode: null, errorMessage: null },
      });
      return reopened[0] ? operationFromRow(reopened[0]) : null;
    }
  }

  async completeOperation(
    operationId: string,
    result: { status: "APPLIED" | "FAILED" | "ABANDONED"; errorCode?: string; errorMessage?: string },
  ): Promise<void> {
    await this.prisma.syncEvent.update({
      where: { id: operationId },
      data: { status: result.status, errorCode: result.errorCode ?? null, errorMessage: result.errorMessage ?? null },
    });
  }

  async recordEvent(input: RecordEventInput): Promise<void> {
    await this.prisma.syncEvent.create({
      data: {
        syncId: input.syncId,
        historyId: input.runId,
        type: input.type,
        actor: input.actor,
        status: input.status,
        side: input.side,
        syncItemId: input.syncItemId,
        trackLabel: input.trackLabel,
        detail: input.detail as Prisma.InputJsonValue | undefined,
        errorCode: input.errorCode,
        errorMessage: input.errorMessage,
      },
    });
  }

  async startRun(syncId: string): Promise<string> {
    const run = await this.prisma.syncHistory.create({ data: { syncId, status: "RUNNING" } });
    return run.id;
  }

  async finishRun(runId: string, result: SyncRunResult): Promise<void> {
    await this.prisma.syncHistory.update({
      where: { id: runId },
      data: {
        status: result.status,
        finishedAt: new Date(),
        fetchedA: result.fetchedA,
        fetchedB: result.fetchedB,
        addedToA: result.addedToA,
        addedToB: result.addedToB,
        removedFromA: result.removedFromA,
        removedFromB: result.removedFromB,
        linked: result.linked,
        unmatched: result.unmatched,
        errors: result.errors,
        errorCode: result.errorCode ?? null,
        errorMessage: result.errorMessage ?? null,
      },
    });
  }

  async updateSync(syncId: string, patch: SyncStatePatch): Promise<void> {
    await this.prisma.playlistSync.update({ where: { id: syncId }, data: patch });
  }
}
