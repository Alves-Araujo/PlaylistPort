import type { NormalizedTrack } from "@/domain/music";
import type { Platform } from "@/domain/platform";
import { logEvent } from "@/lib/logger";
import type { AiDisambiguator } from "../ai/disambiguator";
import type { MusicPlatformAdapter, TrackSearchQuery } from "../platforms/types";
import { STRONG_TAGS, parseTrackTitle } from "./normalize";
import { rankCandidates, scoreCandidate, type ScoredCandidate } from "./scorer";

export type MatchMethod = "CACHE" | "ISRC" | "METADATA" | "AI" | "USER";
export type MatchStatus = "MATCHED" | "NEEDS_REVIEW" | "NOT_FOUND";

export interface MatchThresholds {
  /** Best score required to add a track without asking the user. */
  autoAccept: number;
  /** Below this score nothing is suggested as "possible". */
  review: number;
  /** If the top two candidates are this close (and below 90), ask instead of guessing. */
  ambiguityMargin: number;
}

export const DEFAULT_MATCH_THRESHOLDS: MatchThresholds = { autoAccept: 75, review: 50, ambiguityMargin: 3 };

export interface MatchResult {
  status: MatchStatus;
  method: MatchMethod;
  best: ScoredCandidate | null;
  /** Top candidates (best first), kept for manual review. */
  candidates: ScoredCandidate[];
  searchQueries: number;
}

export interface CachedMapping {
  target: NormalizedTrack;
  score: number;
  method: MatchMethod;
  confirmedByUser: boolean;
}

export interface MappingCache {
  find(source: NormalizedTrack, targetPlatform: Platform, userId: string | null): Promise<CachedMapping | null>;
  save(input: {
    source: NormalizedTrack;
    target: NormalizedTrack;
    score: number;
    method: MatchMethod;
    userId: string | null;
    confirmedByUser: boolean;
  }): Promise<void>;
}

export type CandidateSource = Pick<MusicPlatformAdapter, "platform" | "capabilities" | "searchTracks">;

export interface MatchOptions {
  userId: string | null;
  thresholds?: Partial<MatchThresholds>;
  /** User opted into AI assistance. Platform data policies are still enforced by the disambiguator. */
  allowAi?: boolean;
  /** Tracks already known on the target side (e.g. the destination playlist); matched without API calls. */
  localCandidates?: readonly NormalizedTrack[];
}

const MAX_KEPT_CANDIDATES = 5;
const GLOBAL_CACHE_MIN_SCORE = 90;

/** Search queries ordered from most to least specific. */
export function buildSearchQueries(source: NormalizedTrack): TrackSearchQuery[] {
  const parsed = parseTrackTitle(source.title);
  const versionWords = [...parsed.tags].filter((t) => STRONG_TAGS.has(t)).map((t) => t.replace("_", " "));
  const primaryTitle = [parsed.base, ...versionWords].join(" ").trim();
  const allArtists = [...new Set([...source.artists, ...parsed.featured])];

  const queries: TrackSearchQuery[] = [
    { title: primaryTitle, artists: source.artists.slice(0, 1), album: source.album, durationMs: source.durationMs },
  ];
  if (allArtists.length > 1 || primaryTitle !== parsed.base) {
    queries.push({ title: parsed.base, artists: allArtists, durationMs: source.durationMs });
  }
  return queries;
}

function mergeRanked(pool: ScoredCandidate[], incoming: ScoredCandidate[]): ScoredCandidate[] {
  const byId = new Map(pool.map((c) => [c.track.externalId, c]));
  for (const candidate of incoming) {
    const existing = byId.get(candidate.track.externalId);
    if (!existing || existing.score < candidate.score) byId.set(candidate.track.externalId, candidate);
  }
  return [...byId.values()].sort((a, b) => b.score - a.score);
}

/**
 * Finds the destination track that corresponds to a source track.
 *
 * Order of evidence: cached mapping → tracks already in the destination → ISRC search →
 * metadata search → (optional) AI tie-break between near-identical candidates.
 * The number of search calls per track is bounded by the target's capabilities so
 * quota-bound platforms (YouTube: 100 searches/day) are not exhausted.
 */
export class TrackMatcher {
  constructor(private readonly deps: { cache?: MappingCache; ai?: AiDisambiguator | null } = {}) {}

  /** Pure, offline matching against a known candidate list. */
  matchLocally(
    source: NormalizedTrack,
    candidates: readonly NormalizedTrack[],
    thresholds: Partial<MatchThresholds> = {},
  ): MatchResult {
    const limits = { ...DEFAULT_MATCH_THRESHOLDS, ...thresholds };
    const ranked = rankCandidates(source, candidates);
    return this.classify(ranked, "METADATA", 0, limits);
  }

  async match(source: NormalizedTrack, target: CandidateSource, options: MatchOptions): Promise<MatchResult> {
    const limits = { ...DEFAULT_MATCH_THRESHOLDS, ...options.thresholds };

    const cached = await this.deps.cache?.find(source, target.platform, options.userId);
    if (cached) {
      const rescored = scoreCandidate(source, cached.target);
      const best: ScoredCandidate = { ...rescored, score: Math.max(cached.score, rescored.score) };
      return this.report(source, target.platform, {
        status: "MATCHED",
        method: cached.confirmedByUser ? "USER" : "CACHE",
        best,
        candidates: [best],
        searchQueries: 0,
      });
    }

    let pool: ScoredCandidate[] = [];
    if (options.localCandidates?.length) {
      pool = rankCandidates(source, options.localCandidates);
      if (pool[0] && pool[0].score >= GLOBAL_CACHE_MIN_SCORE) {
        return this.report(source, target.platform, this.classify(pool, "METADATA", 0, limits));
      }
    }

    const budget = Math.max(1, target.capabilities.maxSearchQueriesPerTrack);
    let queries = 0;

    if (source.isrc && target.capabilities.supportsIsrcSearch) {
      const results = await target.searchTracks(
        { title: source.title, artists: source.artists, isrc: source.isrc },
        { limit: 5 },
      );
      queries++;
      pool = mergeRanked(pool, rankCandidates(source, results));
      const top = pool[0];
      if (top?.breakdown.isrcMatch && top.score >= GLOBAL_CACHE_MIN_SCORE) {
        const result = this.classify(pool, "ISRC", queries, limits);
        await this.cacheIfReliable(source, result);
        return this.report(source, target.platform, result);
      }
    }

    for (const query of buildSearchQueries(source)) {
      if (queries >= budget) break;
      const results = await target.searchTracks(query, { limit: 10 });
      queries++;
      pool = mergeRanked(pool, rankCandidates(source, results));
      if (pool[0] && pool[0].score >= GLOBAL_CACHE_MIN_SCORE) break;
    }

    let result = this.classify(pool, "METADATA", queries, limits);
    if (this.isAmbiguous(pool, limits) && options.allowAi && this.deps.ai) {
      result = await this.tieBreakWithAi(source, pool, result, limits);
    }
    await this.cacheIfReliable(source, result);
    return this.report(source, target.platform, result);
  }

  private isAmbiguous(pool: ScoredCandidate[], limits: MatchThresholds): boolean {
    const [first, second] = pool;
    return Boolean(
      first && second && first.score < 90 && second.score >= limits.review && first.score - second.score <= limits.ambiguityMargin,
    );
  }

  private classify(pool: ScoredCandidate[], method: MatchMethod, queries: number, limits: MatchThresholds): MatchResult {
    const candidates = pool.slice(0, MAX_KEPT_CANDIDATES);
    const best = candidates[0] ?? null;
    let status: MatchStatus = "NOT_FOUND";
    if (best && best.score >= limits.autoAccept && !this.isAmbiguous(pool, limits)) status = "MATCHED";
    else if (best && best.score >= limits.review) status = "NEEDS_REVIEW";
    return { status, method, best, candidates, searchQueries: queries };
  }

  private async tieBreakWithAi(
    source: NormalizedTrack,
    pool: ScoredCandidate[],
    fallback: MatchResult,
    limits: MatchThresholds,
  ): Promise<MatchResult> {
    const contenders = pool.filter((c) => c.score >= limits.review).slice(0, 3);
    const choice = await this.deps.ai!.choose(source, contenders);
    if (choice === null) return fallback;
    const chosen = contenders[choice]!;
    const others = pool.filter((c) => c.track.externalId !== chosen.track.externalId);
    return {
      // AI never promotes a match above what the metadata supports.
      status: chosen.score >= limits.autoAccept ? "MATCHED" : "NEEDS_REVIEW",
      method: "AI",
      best: chosen,
      candidates: [chosen, ...others].slice(0, MAX_KEPT_CANDIDATES),
      searchQueries: fallback.searchQueries,
    };
  }

  private async cacheIfReliable(source: NormalizedTrack, result: MatchResult): Promise<void> {
    if (!this.deps.cache || result.status !== "MATCHED" || !result.best) return;
    if (result.best.score < GLOBAL_CACHE_MIN_SCORE || result.method === "AI") return;
    await this.deps.cache.save({
      source,
      target: result.best.track,
      score: result.best.score,
      method: result.method,
      userId: null,
      confirmedByUser: false,
    });
  }

  private report(source: NormalizedTrack, targetPlatform: Platform, result: MatchResult): MatchResult {
    logEvent(result.status === "MATCHED" ? "track.matched" : "track.unmatched", {
      sourcePlatform: source.platform,
      sourceId: source.externalId,
      targetPlatform,
      targetId: result.best?.track.externalId,
      score: result.best?.score,
      status: result.status,
      method: result.method,
      searchQueries: result.searchQueries,
    }, "debug");
    return result;
  }
}
