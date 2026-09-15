import { AppError, QuotaExceededError, isJobFatal, toAppError } from "@/domain/errors";
import { formatTrackLabel, type PlaylistEntry } from "@/domain/music";
import { logEvent } from "@/lib/logger";
import { addMinutes, systemClock, type Clock } from "@/lib/time";
import type { MatchThresholds, TrackMatcher } from "../matching/track-matcher";
import type { MusicPlatformAdapter } from "../platforms/types";
import { indexByKey, planSyncCycle, reconcilePendingOperations, trackKey } from "./planner";
import {
  otherSide,
  sideOf,
  sidePatch,
  type LedgerEntry,
  type Side,
  type SyncConfig,
  type SyncRunCounters,
  type SyncRunResult,
  type SyncStore,
} from "./types";

/** Local linking (no API calls) requires stronger evidence than a normal auto-accept. */
const LOCAL_LINK_THRESHOLD = 85;
const RETRY_BACKOFF_HOURS = [6, 24, 72];

export interface SyncEngineDeps {
  store: SyncStore;
  adapters: Record<Side, MusicPlatformAdapter>;
  matcher: TrackMatcher;
  matchPreferences?: { thresholds?: Partial<MatchThresholds>; allowAi?: boolean };
  clock?: Clock;
}

export interface SyncCycleOutcome {
  status: SyncRunResult["status"];
  counters: SyncRunCounters;
  nextRunAt: Date;
  error?: AppError;
}

interface CycleContext {
  sync: SyncConfig;
  runId: string;
  current: Record<Side, PlaylistEntry[]>;
  ledger: Map<string, LedgerEntry>;
  counters: SyncRunCounters;
  wrote: Record<Side, boolean>;
}

function emptyCounters(): SyncRunCounters {
  return { addedToA: 0, addedToB: 0, removedFromA: 0, removedFromB: 0, linked: 0, unmatched: 0, errors: 0 };
}

/**
 * Polling-based two-way playlist synchronization.
 *
 * Loop prevention & idempotency:
 * 1. The ledger records what is present on each side, including the system's own writes,
 *    so the next diff never sees them as user changes.
 * 2. Every write is preceded by a PENDING operation with a deterministic idempotency key;
 *    interrupted runs are reconciled against real playlist contents before planning.
 * 3. Before adding, the engine checks whether the target already contains the track.
 */
export class SyncEngine {
  private readonly clock: Clock;

  constructor(private readonly deps: SyncEngineDeps) {
    this.clock = deps.clock ?? systemClock;
  }

  private playlistId(sync: SyncConfig, side: Side): string {
    return side === "A" ? sync.playlistAId : sync.playlistBId;
  }

  private allowsPropagation(sync: SyncConfig, from: Side): boolean {
    return sync.direction === "BIDIRECTIONAL" || (sync.direction === "A_TO_B" ? from === "A" : from === "B");
  }

  async runCycle(syncId: string): Promise<SyncCycleOutcome> {
    const { store } = this.deps;
    const sync = await store.getSync(syncId);
    const now = this.clock.now();
    if (!sync || sync.status !== "ACTIVE") {
      return { status: "SKIPPED", counters: emptyCounters(), nextRunAt: addMinutes(now, sync?.intervalMinutes ?? 60) };
    }

    const runId = await store.startRun(syncId);
    const counters = emptyCounters();
    const fetched = { A: false, B: false };
    logEvent("sync.started", { syncId, runId });

    try {
      const ledgerList = await store.listLedger(syncId);
      const pending = await store.listPendingOperations(syncId);
      const tokens = {
        A: await this.deps.adapters.A.getPlaylistSnapshotToken(sync.playlistAId),
        B: await this.deps.adapters.B.getPlaylistSnapshotToken(sync.playlistBId),
      };
      const hasDueRetries = ledgerList.some(
        (e) => e.state === "PENDING_MATCH" || (e.state === "UNMATCHED" && e.nextMatchAttemptAt !== null && e.nextMatchAttemptAt <= now),
      );
      const unchanged = (side: Side) => {
        const stored = side === "A" ? sync.snapshotTokenA : sync.snapshotTokenB;
        return tokens[side] !== null && tokens[side] === stored && pending.length === 0 && ledgerList.length > 0;
      };

      if (unchanged("A") && unchanged("B") && !hasDueRetries) {
        const nextRunAt = addMinutes(now, sync.intervalMinutes);
        await store.finishRun(runId, { ...counters, status: "SKIPPED", fetchedA: false, fetchedB: false });
        await store.updateSync(syncId, { lastSyncedAt: now, nextRunAt, consecutiveFailures: 0, lastError: null, lastErrorCode: null });
        logEvent("sync.skipped", { syncId, reason: "unchanged" });
        return { status: "SKIPPED", counters, nextRunAt };
      }

      const current: Record<Side, PlaylistEntry[]> = { A: [], B: [] };
      for (const side of ["A", "B"] as const) {
        if (unchanged(side)) {
          current[side] = ledgerList
            .filter((e) => sideOf(e, side).present && sideOf(e, side).track)
            .map((e, position) => ({ itemRef: sideOf(e, side).ref ?? "", position, track: sideOf(e, side).track! }));
        } else {
          current[side] = await this.deps.adapters[side].getPlaylistTracks(this.playlistId(sync, side));
          fetched[side] = true;
        }
      }

      const ctx: CycleContext = {
        sync,
        runId,
        current,
        ledger: new Map(ledgerList.map((e) => [e.id, e])),
        counters,
        wrote: { A: false, B: false },
      };

      await this.reconcile(ctx, pending);
      const plan = planSyncCycle({ ledger: [...ctx.ledger.values()], current, now });

      for (const update of plan.refUpdates) {
        await this.updateEntry(ctx, update.entryId, sidePatch(update.side, { ref: update.ref }));
      }
      for (const removal of plan.removals) await this.handleRemoval(ctx, removal.entryId, removal.side);
      for (const addition of plan.additions) await this.handleAddition(ctx, addition.side, addition.entry, addition.existingEntryId);
      for (const retry of plan.retries) {
        const entry = ctx.ledger.get(retry.entryId);
        if (entry && sideOf(entry, retry.fromSide).present && !sideOf(entry, otherSide(retry.fromSide)).present) {
          await this.propagateAddition(ctx, entry, retry.fromSide);
        }
      }

      // Our own writes change the platform token; force a full read next cycle instead of
      // trusting a token fetched after the write (a user edit could hide behind it).
      const nextRunAt = addMinutes(this.clock.now(), sync.intervalMinutes);
      const status = counters.errors > 0 ? "PARTIAL" : "COMPLETED";
      await store.finishRun(runId, { ...counters, status, fetchedA: fetched.A, fetchedB: fetched.B });
      await store.updateSync(syncId, {
        snapshotTokenA: ctx.wrote.A ? null : tokens.A,
        snapshotTokenB: ctx.wrote.B ? null : tokens.B,
        lastSyncedAt: this.clock.now(),
        nextRunAt,
        consecutiveFailures: 0,
        lastError: null,
        lastErrorCode: null,
        status: "ACTIVE",
      });
      logEvent("sync.completed", { syncId, runId, status, ...counters });
      return { status, counters, nextRunAt };
    } catch (caught) {
      const error = toAppError(caught);
      const failures = sync.consecutiveFailures + 1;
      let nextRunAt = addMinutes(this.clock.now(), Math.min(sync.intervalMinutes * 2 ** Math.min(failures, 5), 24 * 60));
      if (error instanceof QuotaExceededError) nextRunAt = error.resetAt;
      const needsUser = error.code === "REAUTH_REQUIRED" || error.code === "FORBIDDEN" || error.code === "NOT_FOUND";

      await store.finishRun(runId, {
        ...counters,
        status: "FAILED",
        fetchedA: fetched.A,
        fetchedB: fetched.B,
        errorCode: error.code,
        errorMessage: error.userMessage,
      });
      await store.updateSync(syncId, {
        nextRunAt,
        consecutiveFailures: failures,
        lastErrorCode: error.code,
        lastError: error.userMessage,
        status: needsUser ? "ERROR" : "ACTIVE",
      });
      logEvent("sync.failed", { syncId, runId, error: caught, nextRunAt }, "error");
      return { status: "FAILED", counters, nextRunAt, error };
    }
  }

  private async updateEntry(ctx: CycleContext, entryId: string, patch: Partial<Omit<LedgerEntry, "id">>): Promise<LedgerEntry> {
    const updated = await this.deps.store.updateEntry(entryId, patch);
    ctx.ledger.set(entryId, updated);
    return updated;
  }

  private linkedKeys(ctx: CycleContext, side: Side): Set<string> {
    const keys = new Set<string>();
    for (const entry of ctx.ledger.values()) {
      const view = sideOf(entry, side);
      if (view.key && view.present) keys.add(view.key);
    }
    return keys;
  }

  private async reconcile(ctx: CycleContext, pending: Awaited<ReturnType<SyncStore["listPendingOperations"]>>): Promise<void> {
    if (pending.length === 0) return;
    const result = reconcilePendingOperations([...ctx.ledger.values()], pending, ctx.current);
    for (const { entryId, patch } of result.entryPatches) await this.updateEntry(ctx, entryId, patch);
    for (const { operationId, status } of result.operationResults) {
      await this.deps.store.completeOperation(operationId, { status });
    }
  }

  private async handleRemoval(ctx: CycleContext, entryId: string, side: Side): Promise<void> {
    const { store } = this.deps;
    let entry = ctx.ledger.get(entryId);
    if (!entry) return;
    const label = formatTrackLabel(sideOf(entry, side).track ?? { title: "Faixa desconhecida", artists: [] });
    const target = otherSide(side);

    entry = await this.updateEntry(ctx, entry.id, sidePatch(side, { present: false }));
    await store.recordEvent({ syncId: ctx.sync.id, runId: ctx.runId, type: "REMOVE", actor: "USER", status: "APPLIED", side, syncItemId: entry.id, trackLabel: label });

    const targetView = sideOf(entry, target);
    if (!targetView.present || !targetView.ref || !ctx.sync.propagateRemovals || !this.allowsPropagation(ctx.sync, side)) {
      await this.updateEntry(ctx, entry.id, { state: "REMOVED" });
      return;
    }

    const operation = await store.beginOperation({
      syncId: ctx.sync.id,
      runId: ctx.runId,
      idempotencyKey: `${ctx.sync.id}:REMOVE:${target}:${entry.id}:g${entry.generation}`,
      type: "REMOVE",
      side: target,
      syncItemId: entry.id,
      targetKey: targetView.key,
      trackLabel: label,
    });
    if (!operation) return;

    try {
      await this.deps.adapters[target].removeTracks(this.playlistId(ctx.sync, target), [{ itemRef: targetView.ref }]);
      await this.updateEntry(ctx, entry.id, { ...sidePatch(target, { present: false }), state: "REMOVED" });
      await store.completeOperation(operation.id, { status: "APPLIED" });
      ctx.current[target] = ctx.current[target].filter((e) => trackKey(e) !== targetView.key);
      ctx.wrote[target] = true;
      if (target === "A") ctx.counters.removedFromA++;
      else ctx.counters.removedFromB++;
      logEvent("sync.operation_applied", { syncId: ctx.sync.id, type: "REMOVE", side: target });
    } catch (caught) {
      await this.failOperation(ctx, operation.id, entry.id, target, label, caught);
    }
  }

  private async handleAddition(ctx: CycleContext, side: Side, playlistEntry: PlaylistEntry, existingEntryId?: string): Promise<void> {
    const key = trackKey(playlistEntry);
    // An earlier step in this cycle (e.g. linking during the initial merge) may already cover it.
    if (!existingEntryId && this.linkedKeys(ctx, side).has(key)) return;

    // The same song may already be known on the other side without a counterpart yet
    // (e.g. a write succeeded but recording it failed). Link instead of propagating again.
    if (!existingEntryId) {
      const orphan = this.findOrphanCounterpart(ctx, side, playlistEntry);
      if (orphan) {
        await this.link(ctx, orphan.entry, side, playlistEntry, orphan.score, formatTrackLabel(playlistEntry.track));
        return;
      }
    }

    let entry: LedgerEntry;
    if (existingEntryId && ctx.ledger.has(existingEntryId)) {
      const previous = ctx.ledger.get(existingEntryId)!;
      entry = await this.updateEntry(ctx, previous.id, {
        ...sidePatch(side, { key, ref: playlistEntry.itemRef, present: true, track: playlistEntry.track }),
        generation: previous.generation + 1,
        state: sideOf(previous, otherSide(side)).present ? "LINKED" : "PENDING_MATCH",
        matchAttempts: 0,
        nextMatchAttemptAt: null,
      });
    } else {
      // Persist the observation before touching the other platform.
      entry = await this.deps.store.createEntry(ctx.sync.id, {
        state: "PENDING_MATCH",
        origin: side,
        keyA: null, refA: null, presentA: false, trackA: null,
        keyB: null, refB: null, presentB: false, trackB: null,
        ...sidePatch(side, { key, ref: playlistEntry.itemRef, present: true, track: playlistEntry.track }),
        generation: 0,
        matchScore: null,
        matchAttempts: 0,
        nextMatchAttemptAt: null,
      });
      ctx.ledger.set(entry.id, entry);
    }

    await this.deps.store.recordEvent({
      syncId: ctx.sync.id,
      runId: ctx.runId,
      type: "ADD",
      actor: "USER",
      status: "APPLIED",
      side,
      syncItemId: entry.id,
      trackLabel: formatTrackLabel(playlistEntry.track),
    });

    if (!sideOf(entry, otherSide(side)).present) await this.propagateAddition(ctx, entry, side);
  }

  private findOrphanCounterpart(ctx: CycleContext, side: Side, playlistEntry: PlaylistEntry): { entry: LedgerEntry; score: number } | null {
    const other = otherSide(side);
    const orphans = [...ctx.ledger.values()].filter(
      (e) => (e.state === "PENDING_MATCH" || e.state === "UNMATCHED") && sideOf(e, other).present && !sideOf(e, side).present && sideOf(e, other).track,
    );
    if (orphans.length === 0) return null;
    const result = this.deps.matcher.matchLocally(
      playlistEntry.track,
      orphans.map((e) => sideOf(e, other).track!),
      { autoAccept: LOCAL_LINK_THRESHOLD },
    );
    if (result.status !== "MATCHED" || !result.best) return null;
    const entry = orphans.find((e) => sideOf(e, other).track!.externalId === result.best!.track.externalId);
    return entry ? { entry, score: result.best.score } : null;
  }

  private async propagateAddition(ctx: CycleContext, entry: LedgerEntry, from: Side): Promise<void> {
    const { store, matcher } = this.deps;
    const to = otherSide(from);
    const source = sideOf(entry, from).track;
    if (!source) return;
    const label = formatTrackLabel(source);

    if (!this.allowsPropagation(ctx.sync, from)) {
      await this.updateEntry(ctx, entry.id, { state: "LINKED" });
      return;
    }

    // 1. Already on the other side (initial merge, or the user added it there too)?
    const linkedOnTarget = this.linkedKeys(ctx, to);
    const unlinkedTarget = ctx.current[to].filter((e) => !linkedOnTarget.has(trackKey(e)));
    const local = matcher.matchLocally(source, unlinkedTarget.map((e) => e.track), { autoAccept: LOCAL_LINK_THRESHOLD });
    if (local.status === "MATCHED" && local.best) {
      const found = unlinkedTarget.find((e) => e.track.externalId === local.best!.track.externalId)!;
      await this.link(ctx, entry, to, found, local.best.score, label);
      return;
    }

    // 2. Resolve the counterpart on the target platform.
    const result = await matcher.match(source, this.deps.adapters[to], {
      userId: ctx.sync.userId,
      thresholds: this.deps.matchPreferences?.thresholds,
      allowAi: this.deps.matchPreferences?.allowAi,
    });

    if (result.status !== "MATCHED" || !result.best) {
      const attempts = entry.matchAttempts + 1;
      const backoff = RETRY_BACKOFF_HOURS[attempts - 1];
      await this.updateEntry(ctx, entry.id, {
        state: "UNMATCHED",
        matchAttempts: attempts,
        matchScore: result.best?.score ?? null,
        nextMatchAttemptAt: backoff ? addMinutes(this.clock.now(), backoff * 60) : null,
      });
      await store.recordEvent({
        syncId: ctx.sync.id,
        runId: ctx.runId,
        type: "UNMATCHED",
        actor: "SYSTEM",
        status: "SKIPPED",
        side: to,
        syncItemId: entry.id,
        trackLabel: label,
        detail: {
          status: result.status,
          bestScore: result.best?.score ?? null,
          candidates: result.candidates.slice(0, 3).map((c) => ({ label: formatTrackLabel(c.track), score: c.score })),
        },
      });
      ctx.counters.unmatched++;
      return;
    }

    const target = result.best.track;

    // 3. Idempotency: never add something the target already contains.
    const existing = indexByKey(ctx.current[to]).get(target.externalId);
    if (existing) {
      if (linkedOnTarget.has(target.externalId)) {
        await this.updateEntry(ctx, entry.id, { state: "UNMATCHED", nextMatchAttemptAt: null, matchScore: result.best.score });
        await store.recordEvent({
          syncId: ctx.sync.id, runId: ctx.runId, type: "UNMATCHED", actor: "SYSTEM", status: "SKIPPED", side: to,
          syncItemId: entry.id, trackLabel: label, detail: { reason: "A correspondente já está vinculada a outra faixa." },
        });
        ctx.counters.unmatched++;
      } else {
        await this.link(ctx, entry, to, existing, result.best.score, label);
      }
      return;
    }

    // 4. Write with a PENDING operation recorded first.
    const operation = await store.beginOperation({
      syncId: ctx.sync.id,
      runId: ctx.runId,
      idempotencyKey: `${ctx.sync.id}:ADD:${to}:${entry.id}:g${entry.generation}`,
      type: "ADD",
      side: to,
      syncItemId: entry.id,
      targetKey: target.externalId,
      trackLabel: label,
    });
    if (!operation) return;

    try {
      const { entries } = await this.deps.adapters[to].addTracks(this.playlistId(ctx.sync, to), [target]);
      const created = entries[0] ?? { itemRef: target.uri ?? target.externalId, position: -1, track: target };
      await this.updateEntry(ctx, entry.id, {
        ...sidePatch(to, { key: target.externalId, ref: created.itemRef, present: true, track: target }),
        state: "LINKED",
        matchScore: result.best.score,
        nextMatchAttemptAt: null,
      });
      await store.completeOperation(operation.id, { status: "APPLIED" });
      ctx.current[to].push(created);
      ctx.wrote[to] = true;
      if (to === "A") ctx.counters.addedToA++;
      else ctx.counters.addedToB++;
      logEvent("sync.operation_applied", { syncId: ctx.sync.id, type: "ADD", side: to, score: result.best.score });
    } catch (caught) {
      await this.failOperation(ctx, operation.id, entry.id, to, label, caught);
    }
  }

  private async link(ctx: CycleContext, entry: LedgerEntry, side: Side, found: PlaylistEntry, score: number, label: string) {
    await this.updateEntry(ctx, entry.id, {
      ...sidePatch(side, { key: trackKey(found), ref: found.itemRef, present: true, track: found.track }),
      state: "LINKED",
      matchScore: score,
      nextMatchAttemptAt: null,
    });
    await this.deps.store.recordEvent({
      syncId: ctx.sync.id, runId: ctx.runId, type: "LINK", actor: "SYSTEM", status: "APPLIED", side,
      syncItemId: entry.id, trackLabel: label, detail: { score },
    });
    ctx.counters.linked++;
  }

  private async failOperation(ctx: CycleContext, operationId: string, entryId: string, side: Side, label: string, caught: unknown) {
    const error = toAppError(caught);
    await this.deps.store.completeOperation(operationId, { status: "FAILED", errorCode: error.code, errorMessage: error.message });
    logEvent("sync.operation_failed", { syncId: ctx.sync.id, side, error: caught }, "warn");
    if (isJobFatal(caught)) throw caught;
    ctx.counters.errors++;
    await this.deps.store.recordEvent({
      syncId: ctx.sync.id, runId: ctx.runId, type: "ERROR", actor: "SYSTEM", status: "FAILED", side,
      syncItemId: entryId, trackLabel: label, errorCode: error.code, errorMessage: error.userMessage,
    });
  }
}
