import { cleanArtistName, normalizeText } from "./normalize";

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  let current = new Array<number>(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    current[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      current[j] = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + cost);
    }
    [previous, current] = [current, previous];
  }
  return previous[b.length]!;
}

/** Normalized edit similarity in [0, 1]. */
export function editRatio(a: string, b: string): number {
  const longest = Math.max(a.length, b.length);
  if (longest === 0) return 1;
  return 1 - levenshtein(a, b) / longest;
}

function tokens(value: string): string[] {
  return value.split(" ").filter(Boolean);
}

/** Similarity of the alphabetically sorted token strings (order-insensitive). */
export function tokenSortRatio(a: string, b: string): number {
  return editRatio(tokens(a).sort().join(" "), tokens(b).sort().join(" "));
}

/** fuzzywuzzy-style token set ratio: tolerant to extra words on one side. */
export function tokenSetRatio(a: string, b: string): number {
  const setA = new Set(tokens(a));
  const setB = new Set(tokens(b));
  const intersection = [...setA].filter((t) => setB.has(t)).sort();
  const onlyA = [...setA].filter((t) => !setB.has(t)).sort();
  const onlyB = [...setB].filter((t) => !setA.has(t)).sort();
  const base = intersection.join(" ");
  const combinedA = [base, ...onlyA].filter(Boolean).join(" ");
  const combinedB = [base, ...onlyB].filter(Boolean).join(" ");
  if (!base) return editRatio(combinedA, combinedB);
  return Math.max(editRatio(base, combinedA), editRatio(base, combinedB), editRatio(combinedA, combinedB));
}

/**
 * Title-like similarity in [0, 1]. Blends token-set and token-sort ratios so that
 * "Love" vs "Love Story" is not considered identical, while word order and
 * punctuation differences are tolerated.
 */
export function textSimilarity(rawA: string, rawB: string): number {
  const a = normalizeText(rawA);
  const b = normalizeText(rawB);
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  if (a === b) return 1;
  const blended = 0.5 * tokenSetRatio(a, b) + 0.5 * tokenSortRatio(a, b);
  return Math.max(editRatio(a, b), blended);
}

function containsPhrase(haystack: string, needle: string): boolean {
  if (!needle) return false;
  return ` ${haystack} `.includes(` ${needle} `);
}

/**
 * Best similarity between the source artists and candidate artists.
 * `candidateContext` (e.g. raw video title + channel name) lets YouTube results that
 * only mention the artist in the title still score well.
 */
export function artistSimilarity(
  sourceArtists: readonly string[],
  candidateArtists: readonly string[],
  candidateContext?: string,
): number {
  const source = sourceArtists.map((a) => normalizeText(cleanArtistName(a))).filter(Boolean);
  const candidate = candidateArtists.map((a) => normalizeText(cleanArtistName(a))).filter(Boolean);
  if (source.length === 0) return 0;

  let best = 0;
  for (const s of source) for (const c of candidate) best = Math.max(best, textSimilarity(s, c));
  if (candidate.length > 0) best = Math.max(best, textSimilarity(source.join(" "), candidate.join(" ")));

  const context = candidateContext ? normalizeText(candidateContext) : "";
  if (context && containsPhrase(context, source[0]!)) best = Math.max(best, 0.9);
  return best;
}

/** Duration agreement in [0, 1], or null when either side is unknown. */
export function durationSimilarity(aMs: number | null | undefined, bMs: number | null | undefined): number | null {
  if (aMs == null || bMs == null || aMs <= 0 || bMs <= 0) return null;
  const diffSeconds = Math.abs(aMs - bMs) / 1000;
  if (diffSeconds <= 2) return 1;
  if (diffSeconds <= 5) return 0.9;
  if (diffSeconds <= 10) return 0.7;
  if (diffSeconds <= 20) return 0.4;
  if (diffSeconds <= 45) return 0.15;
  return 0;
}
