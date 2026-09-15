import type { NormalizedTrack } from "@/domain/music";
import { STRONG_TAGS, normalizeText, parseTrackTitle, splitArtistNames, type VersionTag } from "./normalize";
import { artistSimilarity, durationSimilarity, textSimilarity } from "./similarity";

export type MatchConfidence = "HIGH" | "PROBABLE" | "UNCERTAIN" | "LOW";

export interface ScoreBreakdown {
  title: number;
  artist: number;
  album: number | null;
  duration: number | null;
  isrcMatch: boolean;
  versionPenalty: number;
  /** Version tags present on only one side (e.g. ["+live"] means the candidate is live). */
  versionDiff: string[];
}

export interface ScoredCandidate {
  track: NormalizedTrack;
  score: number;
  confidence: MatchConfidence;
  breakdown: ScoreBreakdown;
}

const WEIGHTS = { title: 0.45, artist: 0.3, duration: 0.2, album: 0.05 } as const;

export function confidenceForScore(score: number): MatchConfidence {
  if (score >= 90) return "HIGH";
  if (score >= 75) return "PROBABLE";
  if (score >= 50) return "UNCERTAIN";
  return "LOW";
}

function versionPenalty(source: Set<VersionTag>, candidate: Set<VersionTag>): { penalty: number; diff: string[] } {
  let penalty = 0;
  const diff: string[] = [];
  for (const tag of candidate) {
    if (source.has(tag)) continue;
    penalty += STRONG_TAGS.has(tag) ? 18 : 5;
    diff.push(`+${tag}`);
  }
  for (const tag of source) {
    if (candidate.has(tag)) continue;
    penalty += STRONG_TAGS.has(tag) ? 12 : 3;
    diff.push(`-${tag}`);
  }
  return { penalty: Math.min(penalty, 45), diff };
}

function artistsWithFeatured(track: NormalizedTrack, featured: string[]): string[] {
  const artists = track.artists.flatMap((a) => [a, ...splitArtistNames(a)]);
  return [...new Set([...artists, ...featured])];
}

/**
 * Deterministic 0–100 score describing how likely `candidate` is the same recording as `source`.
 *
 * - ISRC equality is treated as authoritative (same recording).
 * - Otherwise a weighted blend of title, artist, duration and album similarity is used,
 *   minus penalties for version mismatches (live, remix, cover...).
 * - Hard caps prevent a strong title match with the wrong artist from being auto-accepted.
 */
export function scoreCandidate(source: NormalizedTrack, candidate: NormalizedTrack): ScoredCandidate {
  const sourceTitle = parseTrackTitle(source.title);
  const candidateTitle = parseTrackTitle(candidate.title);
  const candidateRawTags = candidate.meta?.rawTitle ? parseTrackTitle(candidate.meta.rawTitle).tags : new Set<VersionTag>();
  const candidateTags = new Set([...candidateTitle.tags, ...candidateRawTags]);

  let title = textSimilarity(sourceTitle.base, candidateTitle.base);
  const context = [candidate.meta?.rawTitle, candidate.meta?.channelTitle].filter(Boolean).join(" ");
  // Uploads formatted "Title - Artist" get parsed backwards; recover when both appear verbatim.
  if (title < 0.6 && context) {
    const normalizedContext = ` ${normalizeText(context)} `;
    const hasTitle = normalizedContext.includes(` ${normalizeText(sourceTitle.base)} `);
    const hasArtist = source.artists.some((a) => normalizedContext.includes(` ${normalizeText(a)} `));
    if (hasTitle && hasArtist) title = 0.8;
  }
  const artist = artistSimilarity(
    artistsWithFeatured(source, sourceTitle.featured),
    artistsWithFeatured(candidate, candidateTitle.featured),
    context || undefined,
  );
  const album = source.album && candidate.album ? textSimilarity(source.album, candidate.album) : null;
  const duration = durationSimilarity(source.durationMs, candidate.durationMs);
  const isrcMatch = Boolean(source.isrc && candidate.isrc && source.isrc.toUpperCase() === candidate.isrc.toUpperCase());

  let weighted = WEIGHTS.title * title + WEIGHTS.artist * artist;
  let totalWeight = WEIGHTS.title + WEIGHTS.artist;
  if (duration !== null) {
    weighted += WEIGHTS.duration * duration;
    totalWeight += WEIGHTS.duration;
  }
  if (album !== null) {
    weighted += WEIGHTS.album * album;
    totalWeight += WEIGHTS.album;
  }
  let score = (weighted / totalWeight) * 100;

  const { penalty, diff } = versionPenalty(sourceTitle.tags, candidateTags);

  if (isrcMatch) {
    score = duration === null || duration >= 0.7 ? 100 : 90;
  } else {
    score -= penalty;
    if (candidate.meta?.isOfficialArtistChannel && artist >= 0.8) score += 3;
    if (artist < 0.5) score = Math.min(score, 60);
    if (title < 0.6) score = Math.min(score, 45);
    // Without duration evidence we never claim "very reliable".
    if (duration === null) score = Math.min(score, 89);
  }

  const rounded = Math.round(Math.max(0, Math.min(100, score)));
  return {
    track: candidate,
    score: rounded,
    confidence: confidenceForScore(rounded),
    breakdown: {
      title: round2(title),
      artist: round2(artist),
      album: album === null ? null : round2(album),
      duration,
      isrcMatch,
      versionPenalty: isrcMatch ? 0 : penalty,
      versionDiff: diff,
    },
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function rankCandidates(source: NormalizedTrack, candidates: readonly NormalizedTrack[]): ScoredCandidate[] {
  const seen = new Set<string>();
  const scored: ScoredCandidate[] = [];
  for (const candidate of candidates) {
    if (seen.has(candidate.externalId)) continue;
    seen.add(candidate.externalId);
    scored.push(scoreCandidate(source, candidate));
  }
  return scored.sort((a, b) => b.score - a.score);
}
