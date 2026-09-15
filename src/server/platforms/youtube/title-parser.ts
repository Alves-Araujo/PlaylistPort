import { cleanArtistName, splitArtistNames } from "@/server/matching/normalize";

export interface ParsedVideoTitle {
  title: string;
  artists: string[];
  isOfficialArtistChannel: boolean;
}

const SEPARATOR = /\s+[-–—~]\s+/;
const QUOTED_TITLE = /^(.+?)\s+["“«](.+?)["”»]/;

/**
 * YouTube has no structured artist/title fields. Heuristics, in order:
 * 1. Auto-generated "Artist - Topic" channels: the video title is the song title.
 * 2. "Artist - Title (Official Video)" style titles.
 * 3. Artist "Title" style titles.
 * 4. Fallback: channel name (minus VEVO/Official) as artist.
 */
export function parseYouTubeVideoTitle(rawTitle: string, channelTitle: string | null | undefined): ParsedVideoTitle {
  const channel = channelTitle?.trim() ?? "";
  const isTopic = /\s-\sTopic$/i.test(channel);
  const isVevo = /VEVO$/.test(channel);
  const channelArtist = cleanArtistName(channel);
  const title = rawTitle.trim();

  if (isTopic) {
    return { title, artists: channelArtist ? [channelArtist] : [], isOfficialArtistChannel: true };
  }

  const separatorMatch = SEPARATOR.exec(title);
  if (separatorMatch && separatorMatch.index > 0) {
    const left = title.slice(0, separatorMatch.index).trim();
    const right = title.slice(separatorMatch.index + separatorMatch[0].length).trim();
    if (left && right) {
      const artists = splitArtistNames(left);
      return { title: right, artists: artists.length ? artists : [left], isOfficialArtistChannel: isVevo };
    }
  }

  const quoted = QUOTED_TITLE.exec(title);
  if (quoted?.[1] && quoted[2]) {
    return { title: quoted[2], artists: splitArtistNames(quoted[1]), isOfficialArtistChannel: isVevo };
  }

  return { title, artists: channelArtist ? [channelArtist] : [], isOfficialArtistChannel: isVevo };
}

/** Parses ISO-8601 durations such as "PT3M20S" or "PT1H2M" into milliseconds. */
export function parseIsoDuration(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(value);
  if (!match) return null;
  const [, d, h, m, s] = match;
  const seconds = Number(d ?? 0) * 86_400 + Number(h ?? 0) * 3_600 + Number(m ?? 0) * 60 + Number(s ?? 0);
  return Math.round(seconds * 1000);
}
