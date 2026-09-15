import { AppError, PlatformError, QuotaExceededError, isJobFatal, toAppError } from "@/domain/errors";
import type { NormalizedTrack } from "@/domain/music";
import { platformName } from "@/domain/platform";
import { chunk, mapWithConcurrency, sleep as defaultSleep } from "@/lib/async";
import { logEvent } from "@/lib/logger";
import { systemClock, type Clock } from "@/lib/time";
import type { ScoredCandidate } from "../matching/scorer";
import type { MatchThresholds, TrackMatcher } from "../matching/track-matcher";
import type { MusicPlatformAdapter } from "../platforms/types";
import type {
  MigrationCounters,
  MigrationItemRecord,
  MigrationJobRecord,
  MigrationStore,
  StoredCandidate,
} from "./types";

const MATCH_BATCH_SIZE = 20;
const MAX_ITEMS = 100_000;
const DEFAULT_MAX_RUNS = 12;
/** Safety margin on top of the platform's "date added" precision. */
const ADD_SPACING_MARGIN_MS = 150;
const PERMANENT_ERROR_CODES = new Set(["REAUTH_REQUIRED", "FORBIDDEN", "NOT_FOUND", "VALIDATION", "UNSUPPORTED", "BAD_REQUEST"]);

export interface MatchPreferences {
  thresholds: Partial<MatchThresholds>;
  allowAi: boolean;
}

export interface MigrationRunnerDeps {
  store: MigrationStore;
  getAdapter(connectionId: string): Promise<MusicPlatformAdapter>;
  matcher: TrackMatcher;
  getMatchPreferences(userId: string): Promise<MatchPreferences>;
  clock?: Clock;
  sleep?: (ms: number) => Promise<void>;
  maxRuns?: number;
}

export type MigrationRunOutcome =
  | { status: "COMPLETED"; counters: MigrationCounters }
  | { status: "WAITING_QUOTA"; resumeAt: Date }
  | { status: "RETRY"; retryAt: Date; error: AppError }
  | { status: "FAILED"; error: AppError }
  | { status: "CANCELLED" }
  | { status: "SKIPPED" };

type AddOutcome = { ok: true; itemRef: string | null } | { ok: false; error: AppError };

interface Placement {
  /** Source positions of the tracks this migration has already added to the target. */
  addedPositions: number[];
  /** Tracks in the target that came from elsewhere (they stay before the migrated ones). */
  base: number;
  /** Current length of the target playlist. */
  length: number;
}

function toStoredCandidate(candidate: ScoredCandidate): StoredCandidate {
  return { track: candidate.track, score: candidate.score, confidence: candidate.confidence, breakdown: candidate.breakdown };
}

/**
 * Order in which tracks are added: oldest "date added" first, so the target's "recently added"
 * sort matches the source. Ties (same second) follow the playlist's own direction — many
 * YouTube Music playlists keep the newest songs at the top. Undated tracks keep playlist order.
 */
export function chronologicalOrder(items: readonly MigrationItemRecord[]): MigrationItemRecord[] {
  const dated = items.filter((i) => i.sourceAddedAt).sort((a, b) => a.position - b.position);
  let rising = 0;
  let falling = 0;
  for (let i = 1; i < dated.length; i++) {
    const delta = dated[i]!.sourceAddedAt!.getTime() - dated[i - 1]!.sourceAddedAt!.getTime();
    if (delta > 0) rising++;
    else if (delta < 0) falling++;
  }
  const newestFirst = falling > rising;
  return [...items].sort((a, b) => {
    const ta = a.sourceAddedAt?.getTime() ?? Number.NEGATIVE_INFINITY;
    const tb = b.sourceAddedAt?.getTime() ?? Number.NEGATIVE_INFINITY;
    if (ta !== tb) return ta - tb;
    return newestFirst ? b.position - a.position : a.position - b.position;
  });
}

/** Index that puts a track at its source position relative to the tracks already added. */
export function insertionIndex(addedPositions: readonly number[], position: number, base: number, length: number): number {
  const before = addedPositions.filter((p) => p < position).length;
  return Math.min(base + before, length);
}

/**
 * Executes a migration job. Designed to be re-entrant: every step is persisted, so the job can
 * be paused (quota), retried (transient errors) or resumed after a crash without duplicating
 * tracks in the destination playlist.
 *
 * Two phases: every track is matched first, then tracks are added one by one in the source's
 * chronological order, each at its source position. This makes both the playlist order and
 * the "recently added" sort identical to the source.
 */
export class MigrationRunner {
  private readonly clock: Clock;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly deps: MigrationRunnerDeps) {
    this.clock = deps.clock ?? systemClock;
    this.sleep = deps.sleep ?? ((ms) => defaultSleep(ms));
  }

  async run(jobId: string): Promise<MigrationRunOutcome> {
    const { store } = this.deps;
    const job = await store.getJob(jobId);
    if (!job || job.status === "FAILED") return { status: "SKIPPED" };
    if (job.status === "CANCELLED") return { status: "CANCELLED" };

    if (!job.sourceConnectionId || !job.targetConnectionId) {
      const error = new AppError({
        code: "NOT_FOUND",
        userMessage: "Uma conexão de plataforma usada por esta migração foi desconectada.",
      });
      await store.updateJob(jobId, { status: "FAILED", completedAt: this.clock.now(), errorCode: error.code, errorMessage: error.userMessage });
      return { status: "FAILED", error };
    }

    await store.updateJob(jobId, {
      status: "RUNNING",
      startedAt: job.startedAt ?? this.clock.now(),
      runCount: job.runCount + 1,
      resumeAt: null,
      errorCode: null,
      errorMessage: null,
    });
    if (job.runCount === 0) {
      logEvent("migration.started", { jobId, userId: job.userId, source: job.sourcePlatform, target: job.targetPlatform });
    }

    try {
      const [source, target] = await Promise.all([
        this.deps.getAdapter(job.sourceConnectionId),
        this.deps.getAdapter(job.targetConnectionId),
      ]);

      if ((await store.countItems(jobId)) === 0) {
        const entries = await source.getPlaylistTracks(job.sourcePlaylistId);
        await store.createItems(
          jobId,
          entries.map((entry, position) => {
            const addedAt = entry.addedAt ? new Date(entry.addedAt) : null;
            return { position, sourceTrack: entry.track, sourceAddedAt: addedAt && !Number.isNaN(addedAt.getTime()) ? addedAt : null };
          }),
        );
        await store.updateJob(jobId, { totalTracks: entries.length });
      }

      const targetPlaylistId = await this.ensureTargetPlaylist(job, target);
      // Re-reading the destination on every run is what makes resumption idempotent.
      const existing = job.targetPlaylistId ? await target.getPlaylistTracks(targetPlaylistId) : [];
      const present = new Set(existing.map((e) => e.track.externalId));
      const localCandidates = existing.map((e) => e.track);
      const preferences = await this.deps.getMatchPreferences(job.userId);

      // Phase 1: find every track.
      for (;;) {
        if (await this.isCancelled(jobId)) return { status: "CANCELLED" };
        const pending = await store.listItems(jobId, ["PENDING"], MATCH_BATCH_SIZE);
        if (pending.length === 0) break;
        await mapWithConcurrency(pending, target.capabilities.recommendedConcurrency, (item) =>
          this.matchItem(job, item, target, preferences, present, localCandidates),
        );
        await this.saveCounters(jobId);
      }

      // Phase 2: add in chronological order, at the source positions.
      const matched = chronologicalOrder(await store.listItems(jobId, ["MATCHED"], MAX_ITEMS));
      if (matched.length > 0) {
        const added = await store.listItems(jobId, ["ADDED"], MAX_ITEMS);
        const placement: Placement = {
          addedPositions: added.map((i) => i.position),
          base: Math.max(0, existing.length - added.length),
          length: existing.length,
        };
        const outcome = await this.addMatched(jobId, target, targetPlaylistId, matched, present, placement);
        if (outcome === "CANCELLED") return { status: "CANCELLED" };
      }

      const counters = await store.summarize(jobId);
      await store.updateJob(jobId, { ...counters, status: "COMPLETED", completedAt: this.clock.now() });
      await store.notify({
        userId: job.userId,
        type: counters.needsReview > 0 ? "MIGRATION_NEEDS_REVIEW" : "MIGRATION_COMPLETED",
        title: counters.needsReview > 0 ? "A migração precisa da sua revisão" : "Migração concluída",
        body:
          counters.needsReview > 0
            ? `“${job.sourcePlaylistName}”: ${counters.needsReview} faixa(s) precisam de uma decisão sua.`
            : `“${job.sourcePlaylistName}” agora está no ${platformName(job.targetPlatform)}.`,
        href: `/migrations/${jobId}`,
      });
      logEvent("migration.completed", { jobId, ...counters });
      return { status: "COMPLETED", counters };
    } catch (caught) {
      return this.handleRunError(job, caught);
    }
  }

  private async isCancelled(jobId: string): Promise<boolean> {
    return (await this.deps.store.getJob(jobId))?.status === "CANCELLED";
  }

  private async handleRunError(job: MigrationJobRecord, caught: unknown): Promise<MigrationRunOutcome> {
    const { store } = this.deps;
    const error = toAppError(caught);
    const counters = await store.summarize(job.id).catch(() => ({}));
    const now = this.clock.now();

    if (caught instanceof QuotaExceededError) {
      await store.updateJob(job.id, {
        ...counters,
        status: "WAITING_QUOTA",
        resumeAt: caught.resetAt,
        errorCode: error.code,
        errorMessage: error.userMessage,
      });
      if (job.status !== "WAITING_QUOTA") {
        await store.notify({
          userId: job.userId,
          type: "MIGRATION_PAUSED",
          title: "Migração pausada",
          body: `A cota diária da API do ${platformName(caught.platform)} acabou. “${job.sourcePlaylistName}” continua automaticamente.`,
          href: `/migrations/${job.id}`,
        });
      }
      logEvent("migration.paused", { jobId: job.id, resumeAt: caught.resetAt, bucket: caught.bucket }, "warn");
      return { status: "WAITING_QUOTA", resumeAt: caught.resetAt };
    }

    const maxRuns = this.deps.maxRuns ?? DEFAULT_MAX_RUNS;
    if (!PERMANENT_ERROR_CODES.has(error.code) && job.runCount + 1 < maxRuns) {
      const delayMs =
        caught instanceof PlatformError && caught.retryAfterMs ? caught.retryAfterMs : Math.min(30_000 * 2 ** job.runCount, 30 * 60_000);
      const retryAt = new Date(now.getTime() + delayMs);
      await store.updateJob(job.id, { ...counters, status: "QUEUED", resumeAt: retryAt, errorCode: error.code, errorMessage: error.userMessage });
      logEvent("migration.failed", { jobId: job.id, retrying: true, retryAt, error: caught }, "warn");
      return { status: "RETRY", retryAt, error };
    }

    await store.updateJob(job.id, { ...counters, status: "FAILED", completedAt: now, errorCode: error.code, errorMessage: error.userMessage });
    await store.notify({
      userId: job.userId,
      type: "MIGRATION_FAILED",
      title: "A migração falhou",
      body: `“${job.sourcePlaylistName}”: ${error.userMessage}`,
      href: `/migrations/${job.id}`,
    });
    logEvent("migration.failed", { jobId: job.id, retrying: false, error: caught }, "error");
    return { status: "FAILED", error };
  }

  private async ensureTargetPlaylist(job: MigrationJobRecord, target: MusicPlatformAdapter): Promise<string> {
    if (job.targetPlaylistId) return job.targetPlaylistId;
    if (job.targetMode === "EXISTING") {
      throw new AppError({ code: "VALIDATION", message: "Existing destination playlist id is missing." });
    }
    const created = await target.createPlaylist({
      name: job.targetPlaylistName,
      description: job.targetDescription,
      visibility: job.targetVisibility,
    });
    await this.deps.store.updateJob(job.id, { targetPlaylistId: created.externalId });
    return created.externalId;
  }

  private async saveCounters(jobId: string): Promise<void> {
    await this.deps.store.updateJob(jobId, await this.deps.store.summarize(jobId));
  }

  private async matchItem(
    job: MigrationJobRecord,
    item: MigrationItemRecord,
    target: MusicPlatformAdapter,
    preferences: MatchPreferences,
    present: Set<string>,
    localCandidates: NormalizedTrack[],
  ): Promise<void> {
    const { store } = this.deps;
    try {
      const result = await this.deps.matcher.match(item.sourceTrack, target, {
        userId: job.userId,
        thresholds: preferences.thresholds,
        allowAi: preferences.allowAi,
        localCandidates,
      });
      const candidates = result.candidates.map(toStoredCandidate);
      // "Accept first option" mode: uncertain matches take the best candidate now, so they are added
      // in chronological order with everything else. Tracks without a plausible candidate stay NOT_FOUND.
      const accepted = result.status === "MATCHED" || (job.reviewMode === "AUTO_ACCEPT" && result.status === "NEEDS_REVIEW");
      if (accepted && result.best) {
        await store.updateItem(item.id, {
          status: present.has(result.best.track.externalId) ? "ALREADY_PRESENT" : "MATCHED",
          matchScore: result.best.score,
          matchMethod: result.method,
          targetTrack: result.best.track,
          candidates,
          errorCode: null,
          errorMessage: null,
        });
      } else {
        await store.updateItem(item.id, {
          status: result.status,
          matchScore: result.best?.score ?? null,
          matchMethod: result.best ? result.method : null,
          targetTrack: null,
          candidates,
        });
      }
    } catch (caught) {
      // One bad track must not stop the migration; job-level problems (quota, auth, outages) do.
      if (!(caught instanceof PlatformError) || isJobFatal(caught)) throw caught;
      await store.updateItem(item.id, {
        status: "FAILED",
        errorCode: caught.code,
        errorMessage: caught.userMessage,
        attempts: item.attempts + 1,
      });
      logEvent("migration.item_failed", { jobId: job.id, itemId: item.id, phase: "match", error: caught }, "warn");
    }
  }

  private async addMatched(
    jobId: string,
    target: MusicPlatformAdapter,
    playlistId: string,
    items: MigrationItemRecord[],
    present: Set<string>,
    placement: Placement,
  ): Promise<"DONE" | "CANCELLED"> {
    const { store } = this.deps;
    const resolution = target.capabilities.addedAtResolutionMs;
    // Distinct "date added" values require one track per request.
    const batchSize = resolution > 0 ? 1 : target.capabilities.maxAddBatchSize;
    const usePositions = target.capabilities.supportsInsertPosition && batchSize === 1;
    let lastAddAt: number | null = null;
    let sinceSave = 0;

    for (const batch of chunk(items, batchSize)) {
      if (await this.isCancelled(jobId)) return "CANCELLED";

      const fresh: MigrationItemRecord[] = [];
      for (const item of batch) {
        const targetId = item.targetTrack?.externalId;
        if (!targetId) {
          await store.updateItem(item.id, { status: "FAILED", errorCode: "INTERNAL", errorMessage: "Faixa correspondente ausente." });
        } else if (present.has(targetId)) {
          await store.updateItem(item.id, { status: "ALREADY_PRESENT" });
        } else {
          present.add(targetId);
          fresh.push(item);
        }
      }
      if (fresh.length === 0) continue;

      if (resolution > 0 && lastAddAt !== null) {
        const wait = resolution + ADD_SPACING_MARGIN_MS - (this.clock.now().getTime() - lastAddAt);
        if (wait > 0) await this.sleep(wait);
      }
      const position = usePositions ? insertionIndex(placement.addedPositions, fresh[0]!.position, placement.base, placement.length) : undefined;
      const outcomes = await this.tryAdd(target, playlistId, fresh, position);
      lastAddAt = this.clock.now().getTime();

      for (const [index, item] of fresh.entries()) {
        const outcome = outcomes[index]!;
        if (outcome.ok) {
          await store.updateItem(item.id, { status: "ADDED", targetItemRef: outcome.itemRef, errorCode: null, errorMessage: null });
          placement.addedPositions.push(item.position);
          placement.length++;
        } else {
          present.delete(item.targetTrack!.externalId);
          await store.updateItem(item.id, {
            status: "FAILED",
            errorCode: outcome.error.code,
            errorMessage: outcome.error.userMessage,
            attempts: item.attempts + 1,
          });
        }
      }

      if (++sinceSave >= 10) {
        await this.saveCounters(jobId);
        sinceSave = 0;
      }
    }
    await this.saveCounters(jobId);
    return "DONE";
  }

  /** Adds a batch; when the platform rejects it, retries one by one to isolate the failing track. */
  private async tryAdd(target: MusicPlatformAdapter, playlistId: string, items: MigrationItemRecord[], position?: number): Promise<AddOutcome[]> {
    try {
      const { entries } = await target.addTracks(
        playlistId,
        items.map((i) => i.targetTrack!),
        position === undefined ? undefined : { position },
      );
      return items.map((_, index) => ({ ok: true as const, itemRef: entries[index]?.itemRef ?? null }));
    } catch (caught) {
      if (!(caught instanceof PlatformError) || isJobFatal(caught)) throw caught;
      if (items.length === 1) {
        logEvent("migration.item_failed", { itemId: items[0]!.id, phase: "add", error: caught }, "warn");
        return [{ ok: false, error: caught }];
      }
      const outcomes: AddOutcome[] = [];
      for (const item of items) outcomes.push(...(await this.tryAdd(target, playlistId, [item])));
      return outcomes;
    }
  }
}
