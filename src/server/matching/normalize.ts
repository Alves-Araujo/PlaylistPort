/**
 * Text normalization used by the matcher. Pure functions, no platform knowledge.
 */

export type VersionTag =
  | "live"
  | "remix"
  | "acoustic"
  | "instrumental"
  | "karaoke"
  | "cover"
  | "sped_up"
  | "slowed"
  | "nightcore"
  | "8d"
  | "demo"
  | "remaster"
  | "radio_edit"
  | "extended";

/** Tags that denote a different recording/arrangement. */
export const STRONG_TAGS: ReadonlySet<VersionTag> = new Set<VersionTag>([
  "live",
  "remix",
  "acoustic",
  "instrumental",
  "karaoke",
  "cover",
  "sped_up",
  "slowed",
  "nightcore",
  "8d",
  "demo",
]);

const TAG_PATTERNS: ReadonlyArray<readonly [VersionTag, RegExp]> = [
  ["live", /\b(live|ao vivo|en vivo|en directo)\b/i],
  ["remix", /\b(remix|rmx|bootleg|vip mix)\b/i],
  ["acoustic", /\b(acoustic|acustico|unplugged)\b/i],
  ["instrumental", /\binstrumental\b/i],
  ["karaoke", /\bkaraoke\b/i],
  ["cover", /\bcover\b/i],
  ["sped_up", /\b(sped[\s-]?up|speed[\s-]?up)\b/i],
  ["slowed", /\b(slowed|reverb)\b/i],
  ["nightcore", /\bnightcore\b/i],
  ["8d", /\b8d\b/i],
  ["demo", /\bdemo\b/i],
  ["remaster", /\bremaster(ed)?\b/i],
  ["radio_edit", /\bradio (edit|version|mix)\b/i],
  ["extended", /\bextended( mix| version)?\b/i],
];

/** Bracketed or suffixed segments that carry no identity information. */
const NOISE_PATTERN =
  /\b(official|oficial|music video|video|videoclip|clipe|audio|lyric|lyrics|letra|visuali[sz]er|hd|hq|4k|mv|m\/v|explicit|clean|color coded|full song|premiere)\b/i;

const FEATURING_PATTERN = /^(?:feat\.?|ft\.?|featuring|with)\s+(.+)$/i;
const INLINE_FEATURING_PATTERN = /\s+(?:feat\.?|ft\.?|featuring)\s+(.+)$/i;
const ARTIST_SEPARATOR = /\s*(?:,|&|\+|\s\/\s|\bx\b|\band\b|\be\b|\by\b|\bfeat\.?|\bft\.?|\bfeaturing\b|\bwith\b)\s*/i;

/** Removes Latin combining accents only, so scripts like Japanese keep their voicing marks. */
export function stripDiacritics(value: string): string {
  return value.normalize("NFKD").replace(/[̀-ͯ]/g, "").normalize("NFC");
}

/** Lowercase, accent-free, punctuation-free, single-spaced. Keeps non-Latin letters. */
export function normalizeText(value: string): string {
  return stripDiacritics(value)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`´]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function detectVersionTags(value: string): Set<VersionTag> {
  const tags = new Set<VersionTag>();
  const normalized = stripDiacritics(value);
  for (const [tag, pattern] of TAG_PATTERNS) if (pattern.test(normalized)) tags.add(tag);
  return tags;
}

export function splitArtistNames(value: string): string[] {
  return value
    .split(ARTIST_SEPARATOR)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

export interface ParsedTitle {
  /** Title without version tags, featuring credits or noise. */
  base: string;
  featured: string[];
  tags: Set<VersionTag>;
}

/**
 * Parses a track title such as "Song (feat. X) [Live] - Remastered 2011".
 * Version information is only read from brackets, dash suffixes and "live at" phrases,
 * so titles like "Live Forever" are not tagged as live versions.
 */
export function parseTrackTitle(title: string): ParsedTitle {
  const featured: string[] = [];
  const tags = new Set<VersionTag>();
  let working = title.normalize("NFKC");

  working = working.replace(/[([【]([^)\]】]*)[)\]】]/g, (_match, inner: string) => {
    const content = inner.trim();
    const feat = FEATURING_PATTERN.exec(content);
    if (feat?.[1]) {
      featured.push(...splitArtistNames(feat[1]));
      return " ";
    }
    const segmentTags = detectVersionTags(content);
    segmentTags.forEach((t) => tags.add(t));
    if (segmentTags.size > 0 || NOISE_PATTERN.test(content) || content === "") return " ";
    return ` ${content} `;
  });

  const segments = working.split(/\s+[-–—|]\s+/);
  const kept: string[] = [segments[0] ?? ""];
  for (const segment of segments.slice(1)) {
    const segmentTags = detectVersionTags(segment);
    segmentTags.forEach((t) => tags.add(t));
    if (segmentTags.size === 0 && !NOISE_PATTERN.test(segment)) kept.push(segment);
  }
  working = kept.join(" - ");

  const inlineFeat = INLINE_FEATURING_PATTERN.exec(working);
  if (inlineFeat?.[1]) {
    featured.push(...splitArtistNames(inlineFeat[1]));
    working = working.slice(0, inlineFeat.index);
  }

  if (/\blive (at|from|in|on)\b/i.test(working)) {
    tags.add("live");
    working = working.replace(/\blive (at|from|in|on)\b.*$/i, "");
  }

  const base = working.replace(/\s+/g, " ").replace(/[\s\-–—|:]+$/, "").trim();
  return { base: base || title.trim(), featured, tags };
}

/** Removes decorations that platforms append to artist/channel names. */
export function cleanArtistName(value: string): string {
  return value
    .replace(/\s+-\s+topic$/i, "")
    .replace(/VEVO$/, "")
    .replace(/\s*\b(official|oficial)\b\s*(channel|artist channel)?\s*$/i, "")
    .trim();
}
