import type { Platform } from "./platform";

export type Visibility = "PUBLIC" | "UNLISTED" | "PRIVATE";

/**
 * Platform-agnostic representation of a track. Adapters map their native
 * payloads into this shape; the rest of the application only uses this type.
 */
export interface NormalizedTrack {
  platform: Platform;
  /** Native id (Spotify track id, YouTube video id, ...). */
  externalId: string;
  /** Native URI when the platform uses one for writes (e.g. spotify:track:...). */
  uri?: string | null;
  title: string;
  artists: string[];
  album?: string | null;
  durationMs?: number | null;
  /** International Standard Recording Code, when the platform exposes it. */
  isrc?: string | null;
  explicit?: boolean | null;
  url?: string | null;
  imageUrl?: string | null;
  /** Extra hints used by the matcher; never persisted long-term for YouTube data. */
  meta?: TrackMeta;
}

export interface TrackMeta {
  /** Unparsed title as returned by the platform (e.g. "Artist - Song (Official Video)"). */
  rawTitle?: string;
  /** Uploader channel name for video platforms. */
  channelTitle?: string;
  /** True for auto-generated "Artist - Topic" channels or verified artist channels. */
  isOfficialArtistChannel?: boolean;
}

/** A track as it appears inside a playlist. */
export interface PlaylistEntry {
  /**
   * Handle required to remove this entry. Spotify removes by track URI,
   * YouTube removes by playlistItem id.
   */
  itemRef: string;
  position: number;
  addedAt?: string | null;
  track: NormalizedTrack;
}

export interface PlaylistSummary {
  platform: Platform;
  externalId: string;
  name: string;
  description?: string | null;
  imageUrl?: string | null;
  trackCount: number;
  ownerName?: string | null;
  isOwner: boolean;
  /** Whether the current user can add/remove items. */
  canEdit: boolean;
  /** Whether items can be read by this app (Spotify: owner or collaborator only). */
  canReadItems: boolean;
  visibility: Visibility;
  /** Cheap change-detection token (Spotify snapshot_id). */
  snapshotToken?: string | null;
  url?: string | null;
}

export interface PlatformAccount {
  /** Stable account identifier used to link the connection. */
  externalAccountId: string;
  /** Id used by the platform to reference the user in other resources (e.g. playlist owner). */
  platformUserId: string;
  displayName: string;
  email?: string | null;
  avatarUrl?: string | null;
}

export function primaryArtist(track: Pick<NormalizedTrack, "artists">): string {
  return track.artists[0] ?? "";
}

export function formatTrackLabel(track: Pick<NormalizedTrack, "title" | "artists">): string {
  const artists = track.artists.join(", ");
  return artists ? `${track.title} — ${artists}` : track.title;
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return "–:––";
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}
