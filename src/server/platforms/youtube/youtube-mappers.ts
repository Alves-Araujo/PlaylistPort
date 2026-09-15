import { PlatformError } from "@/domain/errors";
import type { NormalizedTrack, PlaylistSummary, Visibility } from "@/domain/music";
import { parseRetryAfter, type ErrorClassifier } from "@/lib/http";
import { parseIsoDuration, parseYouTubeVideoTitle } from "./title-parser";
import type { YtErrorBody, YtPlaylist, YtPrivacyStatus, YtThumbnails, YtVideo } from "./youtube-types";

export function bestThumbnail(thumbnails: YtThumbnails | undefined): string | null {
  return thumbnails?.high?.url ?? thumbnails?.medium?.url ?? thumbnails?.standard?.url ?? thumbnails?.default?.url ?? null;
}

export function privacyToVisibility(status: YtPrivacyStatus | undefined): Visibility {
  if (status === "public") return "PUBLIC";
  if (status === "unlisted") return "UNLISTED";
  return "PRIVATE";
}

export function visibilityToPrivacy(visibility: Visibility): YtPrivacyStatus {
  if (visibility === "PUBLIC") return "public";
  if (visibility === "UNLISTED") return "unlisted";
  return "private";
}

export function mapYouTubePlaylist(playlist: YtPlaylist, ownChannelId: string | null): PlaylistSummary {
  const isOwner = ownChannelId === null || playlist.snippet?.channelId === ownChannelId;
  return {
    platform: "YOUTUBE",
    externalId: playlist.id,
    name: playlist.snippet?.title ?? "Untitled playlist",
    description: playlist.snippet?.description || null,
    imageUrl: bestThumbnail(playlist.snippet?.thumbnails),
    trackCount: playlist.contentDetails?.itemCount ?? 0,
    ownerName: playlist.snippet?.channelTitle ?? null,
    isOwner,
    canEdit: isOwner,
    canReadItems: true,
    visibility: privacyToVisibility(playlist.status?.privacyStatus),
    snapshotToken: null,
    url: `https://music.youtube.com/playlist?list=${encodeURIComponent(playlist.id)}`,
  };
}

export function mapYouTubeVideo(video: YtVideo): NormalizedTrack {
  const rawTitle = video.snippet?.title ?? "";
  const channelTitle = video.snippet?.channelTitle ?? "";
  const parsed = parseYouTubeVideoTitle(rawTitle, channelTitle);
  return {
    platform: "YOUTUBE",
    externalId: video.id,
    uri: null,
    title: parsed.title,
    artists: parsed.artists,
    album: null,
    durationMs: parseIsoDuration(video.contentDetails?.duration),
    isrc: null,
    explicit: null,
    url: `https://music.youtube.com/watch?v=${encodeURIComponent(video.id)}`,
    imageUrl: bestThumbnail(video.snippet?.thumbnails),
    meta: { rawTitle, channelTitle, isOfficialArtistChannel: parsed.isOfficialArtistChannel },
  };
}

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export function parseYouTubeVideoUrl(input: string): string | null {
  const value = input.trim();
  if (VIDEO_ID.test(value)) return value;
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\.|^m\./, "");
    let id: string | null = null;
    if (host === "youtu.be") id = url.pathname.slice(1).split("/")[0] ?? null;
    else if (host === "youtube.com" || host === "music.youtube.com") {
      id = url.searchParams.get("v") ?? /^\/(?:shorts|embed|live)\/([^/?]+)/.exec(url.pathname)?.[1] ?? null;
    }
    return id && VIDEO_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

const QUOTA_REASONS = new Set(["quotaExceeded", "dailyLimitExceeded"]);
const RATE_REASONS = new Set(["rateLimitExceeded", "userRateLimitExceeded"]);

export const classifyYouTubeError: ErrorClassifier = (status, body, headers) => {
  const error = typeof body === "object" && body !== null ? (body as YtErrorBody).error : undefined;
  const reason = error?.errors?.[0]?.reason ?? error?.status;
  const base = {
    platform: "YOUTUBE" as const,
    status,
    reason,
    message: `YouTube API ${status}${reason ? ` (${reason})` : ""}${error?.message ? `: ${error.message}` : ""}`,
  };

  if (reason && QUOTA_REASONS.has(reason)) return new PlatformError({ ...base, code: "QUOTA_EXCEEDED" });
  if ((reason && RATE_REASONS.has(reason)) || status === 429) {
    return new PlatformError({ ...base, code: "RATE_LIMITED", retryAfterMs: parseRetryAfter(headers.get("retry-after")) });
  }
  if (status === 401) return new PlatformError({ ...base, code: "AUTH_EXPIRED" });
  if (status === 403) {
    if (reason === "insufficientPermissions" || reason === "ACCESS_TOKEN_SCOPE_INSUFFICIENT") {
      return new PlatformError({ ...base, code: "REAUTH_REQUIRED" });
    }
    if (reason === "youtubeSignupRequired" || reason === "channelNotFound") {
      return new PlatformError({
        ...base,
        code: "FORBIDDEN",
        userMessage: "Your Google account needs a YouTube channel before playlists can be created.",
      });
    }
    return new PlatformError({ ...base, code: "FORBIDDEN" });
  }
  if (status === 404) return new PlatformError({ ...base, code: "NOT_FOUND" });
  if (status >= 500) return new PlatformError({ ...base, code: "UNAVAILABLE" });
  return new PlatformError({ ...base, code: "BAD_REQUEST" });
};
