import { createHash } from "node:crypto";
import type { NormalizedTrack, Visibility } from "@/domain/music";
import { parseYouTubeVideoTitle } from "../youtube/title-parser";

/**
 * Fictional catalog for the local sandbox. All artists and songs are invented.
 * Variants (live, lyric uploads, covers, remixes, missing songs) intentionally exercise
 * every matching outcome: high confidence, probable, review and not found.
 */

type VideoVariant = "topic" | "official" | "live" | "lyrics" | "cover" | "remix";

interface SongSeed {
  key: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  youtube: VideoVariant[];
  featuring?: string;
  /** Title as shown on Spotify, when it differs (e.g. "Wildfire - Live"). */
  spotifyTitle?: string;
  onSpotify?: boolean;
}

const SONGS: SongSeed[] = [
  { key: "midnight-drive", title: "Midnight Drive", artist: "Neon Rivers", album: "City Lights", durationSec: 214, youtube: ["topic", "official"] },
  { key: "glass-horizon", title: "Glass Horizon", artist: "Neon Rivers", album: "City Lights", durationSec: 198, youtube: ["official"] },
  { key: "paper-satellites", title: "Paper Satellites", artist: "Aurora Vale", album: "Quiet Orbit", durationSec: 231, youtube: ["topic", "live"] },
  { key: "slow-burn", title: "Slow Burn", artist: "Static Bloom", album: "Pressure Waves", durationSec: 187, youtube: ["topic"] },
  { key: "northern-wires", title: "Northern Wires", artist: "Coastal Echo", album: "Longitude", durationSec: 243, youtube: ["official", "lyrics"] },
  { key: "afterglow-avenue", title: "Afterglow Avenue", artist: "Mira Solen", album: "Afterglow", durationSec: 205, youtube: ["topic", "remix"] },
  { key: "hollow-moon", title: "Hollow Moon", artist: "The Velvet Static", album: "Night Garden", durationSec: 262, youtube: ["live"] },
  { key: "saltwater-hymns", title: "Saltwater Hymns", artist: "Juniper & Ash", album: "Tidebook", durationSec: 219, youtube: ["topic"] },
  { key: "electric-meadow", title: "Electric Meadow", artist: "Low Tide Society", album: "Greenhouse", durationSec: 196, youtube: ["official"] },
  { key: "quiet-machines", title: "Quiet Machines", artist: "Kairo Blue", album: "Circuitry", durationSec: 228, youtube: ["topic"] },
  { key: "golden-static", title: "Golden Static", artist: "Nova Lumen", album: "Radiant", durationSec: 201, youtube: ["lyrics"] },
  { key: "vertigo-blue", title: "Vertigo Blue", artist: "Sable Moon", album: "Blue Room", durationSec: 234, youtube: ["topic", "cover"] },
  { key: "tidal-memory", title: "Tidal Memory", artist: "Echo Parade", album: "Undertow", durationSec: 247, youtube: [] },
  { key: "parallel-hearts", title: "Parallel Hearts", artist: "Aurora Vale", featuring: "Kairo Blue", album: "Quiet Orbit", durationSec: 212, youtube: ["topic"] },
  { key: "cinder-road", title: "Cinder Road", artist: "Harbor Lights Collective", album: "Dust & Diesel", durationSec: 256, youtube: ["official"] },
  { key: "lanterns", title: "Lanterns", artist: "Juniper & Ash", album: "Tidebook", durationSec: 183, youtube: ["topic"] },
  { key: "weightless", title: "Weightless", artist: "Mira Solen", album: "Afterglow", durationSec: 199, youtube: ["topic", "official"] },
  { key: "signal-fire", title: "Signal Fire", artist: "Static Bloom", album: "Pressure Waves", durationSec: 222, youtube: ["topic"] },
  { key: "velvet-hours", title: "Velvet Hours", artist: "The Velvet Static", album: "Night Garden", durationSec: 238, youtube: ["official"] },
  { key: "blue-hour-radio", title: "Blue Hour Radio", artist: "Coastal Echo", album: "Longitude", durationSec: 208, youtube: ["topic"] },
  { key: "silver-lining", title: "Silver Lining", artist: "Low Tide Society", featuring: "Mira Solen", album: "Greenhouse", durationSec: 215, youtube: ["official"] },
  { key: "runaway-satellites", title: "Runaway Satellites", artist: "Neon Rivers", album: "Night Shift", durationSec: 226, youtube: ["topic"] },
  { key: "cold-coffee", title: "Cold Coffee Mornings", artist: "Kairo Blue", album: "Circuitry", durationSec: 191, youtube: ["topic"] },
  { key: "fever-dream-motel", title: "Fever Dream Motel", artist: "Sable Moon", album: "Blue Room", durationSec: 244, youtube: ["official", "live"] },
  { key: "ocean-static", title: "Ocean Static", artist: "Nova Lumen", album: "Radiant", durationSec: 210, youtube: [] },
  { key: "starlit-parking-lot", title: "Starlit Parking Lot", artist: "Echo Parade", album: "Undertow", durationSec: 197, youtube: ["topic"] },
  { key: "orbit-nova", title: "Orbit", artist: "Nova Lumen", album: "Radiant", durationSec: 204, youtube: ["topic"] },
  { key: "orbit-sable", title: "Orbit", artist: "Sable Moon", album: "Blue Room", durationSec: 189, youtube: ["topic"] },
  { key: "wildfire-live", title: "Wildfire", spotifyTitle: "Wildfire - Live", artist: "Harbor Lights Collective", album: "Live at Harbor Hall", durationSec: 281, youtube: ["live"] },
  { key: "wildfire", title: "Wildfire", artist: "Harbor Lights Collective", album: "Dust & Diesel", durationSec: 239, youtube: ["official"] },
  { key: "home-acoustic", title: "Home", spotifyTitle: "Home - Acoustic", artist: "Juniper & Ash", album: "Tidebook Sessions", durationSec: 176, youtube: ["official"] },
  { key: "summer-reruns", title: "Summer Reruns", artist: "Low Tide Society", album: "Greenhouse", durationSec: 202, youtube: ["topic"] },
  { key: "hummingbird", title: "Hummingbird", artist: "Coastal Echo", album: "Longitude", durationSec: 219, youtube: ["official"], onSpotify: false },
  { key: "neon-cathedral", title: "Neon Cathedral", artist: "The Velvet Static", album: "Night Garden", durationSec: 251, youtube: ["topic"], onSpotify: false },
];

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

function hashId(input: string, length: number, alphabet: string): string {
  const bytes = createHash("sha256").update(input).digest();
  let id = "";
  for (let i = 0; i < length; i++) id += alphabet[bytes[i % bytes.length]! % alphabet.length];
  return id;
}

export function sandboxSpotifyId(songKey: string): string {
  return hashId(`spotify:${songKey}`, 22, BASE62);
}

export function sandboxYouTubeId(songKey: string, variant: VideoVariant): string {
  return hashId(`youtube:${songKey}:${variant}`, 11, `${BASE62}-_`);
}

function spotifyTrack(song: SongSeed): NormalizedTrack {
  const id = sandboxSpotifyId(song.key);
  const baseTitle = song.spotifyTitle ?? song.title;
  return {
    platform: "SPOTIFY",
    externalId: id,
    uri: `spotify:track:${id}`,
    title: song.featuring ? `${baseTitle} (feat. ${song.featuring})` : baseTitle,
    artists: song.featuring ? [song.artist, song.featuring] : [song.artist],
    album: song.album,
    durationMs: song.durationSec * 1000,
    isrc: `TB${hashId(`isrc:${song.key}`, 10, "0123456789")}`,
    explicit: false,
    url: null,
    imageUrl: null,
  };
}

function youtubeVideo(song: SongSeed, variant: VideoVariant): NormalizedTrack {
  const feat = song.featuring ? ` (feat. ${song.featuring})` : "";
  const compactArtist = song.artist.replace(/[^A-Za-z]/g, "");
  const shapes: Record<VideoVariant, { raw: string; channel: string; offsetSec: number }> = {
    topic: { raw: `${song.title}${feat}`, channel: `${song.artist} - Topic`, offsetSec: 0 },
    official: { raw: `${song.artist} - ${song.title}${feat} (Official Video)`, channel: `${compactArtist}VEVO`, offsetSec: 9 },
    live: { raw: `${song.artist} - ${song.title} (Live at Harbor Hall)`, channel: song.artist, offsetSec: 38 },
    lyrics: { raw: `${song.title} (Lyrics) - ${song.artist}`, channel: "Lyric Garden", offsetSec: 1 },
    cover: { raw: `June Harbor - ${song.title} (${song.artist} Cover)`, channel: "June Harbor", offsetSec: -14 },
    remix: { raw: `${song.artist} - ${song.title} (Nightline Remix)`, channel: "Nightline", offsetSec: 64 },
  };
  const shape = shapes[variant];
  const parsed = parseYouTubeVideoTitle(shape.raw, shape.channel);
  const id = sandboxYouTubeId(song.key, variant);
  return {
    platform: "YOUTUBE",
    externalId: id,
    uri: null,
    title: parsed.title,
    artists: parsed.artists,
    album: null,
    durationMs: (song.durationSec + shape.offsetSec) * 1000,
    isrc: null,
    explicit: null,
    url: null,
    imageUrl: null,
    meta: { rawTitle: shape.raw, channelTitle: shape.channel, isOfficialArtistChannel: parsed.isOfficialArtistChannel },
  };
}

export const SANDBOX_SPOTIFY_TRACKS: readonly NormalizedTrack[] = SONGS.filter((s) => s.onSpotify !== false).map(spotifyTrack);
export const SANDBOX_YOUTUBE_TRACKS: readonly NormalizedTrack[] = SONGS.flatMap((s) => s.youtube.map((v) => youtubeVideo(s, v)));

export interface SandboxPlaylistState {
  id: string;
  name: string;
  description: string | null;
  visibility: Visibility;
  version: number;
  entries: Array<{ itemRef: string; trackId: string; addedAt?: string }>;
}

export interface SandboxState {
  playlists: SandboxPlaylistState[];
  sequence: number;
}

function spotifyEntries(keys: string[]) {
  return keys.map((key) => {
    const id = sandboxSpotifyId(key);
    return { itemRef: `spotify:track:${id}`, trackId: id };
  });
}

export function createInitialSandboxState(platform: "SPOTIFY" | "YOUTUBE"): SandboxState {
  if (platform === "SPOTIFY") {
    return {
      sequence: 10,
      playlists: [
        {
          id: "sbpl_late_night_drive",
          name: "Late Night Drive",
          description: "Synths, city lights and empty highways.",
          visibility: "PUBLIC",
          version: 1,
          entries: spotifyEntries([
            "midnight-drive", "glass-horizon", "paper-satellites", "slow-burn", "northern-wires", "afterglow-avenue",
            "hollow-moon", "runaway-satellites", "fever-dream-motel", "starlit-parking-lot", "orbit-nova",
            "golden-static", "tidal-memory", "wildfire-live", "velvet-hours", "blue-hour-radio",
          ]),
        },
        {
          id: "sbpl_morning_run",
          name: "Morning Run",
          description: "Tempo up. Keep moving.",
          visibility: "PUBLIC",
          version: 1,
          entries: spotifyEntries([
            "electric-meadow", "quiet-machines", "signal-fire", "weightless", "cinder-road", "silver-lining",
            "vertigo-blue", "orbit-sable", "wildfire", "summer-reruns", "parallel-hearts", "ocean-static",
          ]),
        },
        {
          id: "sbpl_sunday_coffee",
          name: "Sunday Coffee",
          description: null,
          visibility: "PRIVATE",
          version: 1,
          entries: spotifyEntries(["saltwater-hymns", "lanterns", "cold-coffee", "home-acoustic", "weightless", "blue-hour-radio"]),
        },
      ],
    };
  }

  const videos = (items: Array<[string, VideoVariant]>, start: number) =>
    items.map(([key, variant], index) => ({ itemRef: `sbi_${start + index}`, trackId: sandboxYouTubeId(key, variant) }));

  return {
    sequence: 100,
    playlists: [
      {
        id: "sbpl_weekend_chill",
        name: "Weekend Chill",
        description: "Slow mornings and long afternoons.",
        visibility: "PUBLIC",
        version: 1,
        entries: videos(
          [
            ["saltwater-hymns", "topic"], ["lanterns", "topic"], ["quiet-machines", "topic"], ["starlit-parking-lot", "topic"],
            ["hummingbird", "official"], ["neon-cathedral", "topic"], ["electric-meadow", "official"],
          ],
          1,
        ),
      },
      {
        id: "sbpl_road_trip",
        name: "Road Trip Mix",
        description: null,
        visibility: "UNLISTED",
        version: 1,
        entries: videos(
          [["cinder-road", "official"], ["midnight-drive", "topic"], ["fever-dream-motel", "official"], ["runaway-satellites", "topic"]],
          50,
        ),
      },
    ],
  };
}
