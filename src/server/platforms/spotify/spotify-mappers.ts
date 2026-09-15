import { PlatformError } from "@/domain/errors";
import type { NormalizedTrack, PlatformAccount, PlaylistSummary } from "@/domain/music";
import { parseRetryAfter, type ErrorClassifier } from "@/lib/http";
import type { TrackSearchQuery } from "../types";
import type { SpotifyPlaylist, SpotifyTrack, SpotifyUser } from "./spotify-types";

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#x27;": "'", "&#39;": "'", "&#x2F;": "/" };

export function decodeHtmlEntities(value: string): string {
  return value.replace(/&(amp|lt|gt|quot|#x27|#39|#x2F);/g, (entity) => ENTITIES[entity] ?? entity);
}

export function mapSpotifyTrack(track: SpotifyTrack | null | undefined): NormalizedTrack | null {
  if (!track || !track.id || track.is_local || (track.type && track.type !== "track")) return null;
  return {
    platform: "SPOTIFY",
    externalId: track.id,
    uri: track.uri,
    title: track.name,
    artists: track.artists.map((a) => a.name).filter(Boolean),
    album: track.album?.name ?? null,
    durationMs: track.duration_ms ?? null,
    isrc: track.external_ids?.isrc?.toUpperCase() ?? null,
    explicit: track.explicit ?? null,
    url: track.external_urls?.spotify ?? null,
    imageUrl: track.album?.images?.[0]?.url ?? null,
  };
}

export function mapSpotifyPlaylist(playlist: SpotifyPlaylist, currentUserId: string): PlaylistSummary {
  const isOwner = playlist.owner?.id === currentUserId;
  const collaborative = Boolean(playlist.collaborative);
  return {
    platform: "SPOTIFY",
    externalId: playlist.id,
    name: playlist.name,
    description: playlist.description ? decodeHtmlEntities(playlist.description) : null,
    imageUrl: playlist.images?.[0]?.url ?? null,
    trackCount: playlist.items?.total ?? playlist.tracks?.total ?? 0,
    ownerName: playlist.owner?.display_name ?? playlist.owner?.id ?? null,
    isOwner,
    canEdit: isOwner || collaborative,
    // Development-mode apps can only read items of owned or collaborative playlists.
    canReadItems: isOwner || collaborative,
    visibility: playlist.public ? "PUBLIC" : "PRIVATE",
    snapshotToken: playlist.snapshot_id ?? null,
    url: playlist.external_urls?.spotify ?? null,
  };
}

export function mapSpotifyAccount(user: SpotifyUser): PlatformAccount {
  return {
    externalAccountId: user.account_id ?? user.id,
    platformUserId: user.id,
    displayName: user.display_name || user.id,
    avatarUrl: user.images?.[0]?.url ?? null,
  };
}

export function spotifyUri(track: Pick<NormalizedTrack, "uri" | "externalId">): string {
  return track.uri ?? `spotify:track:${track.externalId}`;
}

function cleanSearchTerm(value: string): string {
  return value.replace(/[":]/g, " ").replace(/\s+/g, " ").trim();
}

/** Builds a Spotify search `q` using field filters (track:, artist:, isrc:). */
export function buildSpotifySearchQuery(query: TrackSearchQuery): string {
  if (query.isrc) return `isrc:${query.isrc.replace(/[^A-Za-z0-9]/g, "")}`;
  const parts = [`track:"${cleanSearchTerm(query.title)}"`];
  const artist = query.artists[0];
  if (artist) parts.push(`artist:"${cleanSearchTerm(artist)}"`);
  return parts.join(" ");
}

export function buildSpotifyFreeTextQuery(query: TrackSearchQuery): string {
  return cleanSearchTerm([query.title, query.artists[0] ?? ""].join(" "));
}

const TRACK_URL = /open\.spotify\.com\/(?:intl-[a-z]{2}(?:-[a-z]{2})?\/)?track\/([A-Za-z0-9]{22})/;
const TRACK_URI = /^spotify:track:([A-Za-z0-9]{22})$/;

export function parseSpotifyTrackUrl(url: string): string | null {
  const trimmed = url.trim();
  return TRACK_URI.exec(trimmed)?.[1] ?? TRACK_URL.exec(trimmed)?.[1] ?? null;
}

export const classifySpotifyError: ErrorClassifier = (status, body, headers) => {
  const payload = typeof body === "object" && body !== null ? (body as { error?: unknown }).error : undefined;
  const apiError = typeof payload === "object" && payload !== null ? (payload as { message?: string; reason?: string }) : {};
  const text = apiError.message ?? (typeof payload === "string" ? payload : undefined);
  const base = {
    platform: "SPOTIFY" as const,
    status,
    reason: apiError.reason,
    message: `Spotify API ${status}${text ? `: ${text}` : ""}`,
  };

  if (status === 401) return new PlatformError({ ...base, code: "AUTH_EXPIRED" });
  if (status === 403) {
    const notRegistered = /not registered|developer dashboard/i.test(text ?? "");
    return new PlatformError({
      ...base,
      code: "FORBIDDEN",
      userMessage: notRegistered
        ? "Esta conta do Spotify ainda não tem permissão para usar o app. No modo de desenvolvimento, o dono do app precisa adicioná-la no Spotify Developer Dashboard (máximo de 5 usuários)."
        : "O Spotify não permite acesso a este recurso. Só é possível ler ou alterar playlists que você criou ou em que colabora.",
    });
  }
  if (status === 404) return new PlatformError({ ...base, code: "NOT_FOUND" });
  if (status === 429) {
    return new PlatformError({
      ...base,
      code: "RATE_LIMITED",
      retryAfterMs: parseRetryAfter(headers.get("retry-after")) ?? (apiError.reason === "QUOTA_EXCEEDED" ? 5 * 60_000 : undefined),
    });
  }
  if (status >= 500) return new PlatformError({ ...base, code: "UNAVAILABLE" });
  return new PlatformError({ ...base, code: "BAD_REQUEST" });
};
