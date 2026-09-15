import type { NormalizedTrack } from "@/domain/music";
import type { Platform } from "@/domain/platform";
import type {
  MigrationItem,
  MigrationJob,
  Notification,
  PlatformConnection,
  PlaylistSync,
  SyncEvent,
  SyncHistory,
} from "@/generated/prisma/client";
import type {
  CandidateDto,
  ConnectionDto,
  MigrationItemDto,
  MigrationJobDto,
  NotificationDto,
  SyncEventDto,
  SyncRunDto,
  SyncSummaryDto,
  TrackDto,
} from "@/lib/api-types";
import type { StoredCandidate } from "../migration/types";

const iso = (date: Date | null | undefined) => (date ? date.toISOString() : null);

export function playlistUrl(platform: Platform, playlistId: string | null, isSandbox: boolean): string | null {
  if (!playlistId || isSandbox) return null;
  if (platform === "SPOTIFY") return `https://open.spotify.com/playlist/${encodeURIComponent(playlistId)}`;
  if (platform === "YOUTUBE") return `https://music.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
  return null;
}

export function toConnectionDto(connection: PlatformConnection): ConnectionDto {
  return {
    id: connection.id,
    platform: connection.platform,
    status: connection.status,
    displayName: connection.displayName,
    avatarUrl: connection.avatarUrl,
    isSandbox: connection.isSandbox,
    connectedAt: connection.connectedAt.toISOString(),
    scopes: connection.scopes,
    lastError: connection.lastError,
  };
}

export function toTrackDto(track: NormalizedTrack): TrackDto {
  return {
    platform: track.platform,
    externalId: track.externalId,
    title: track.title,
    artists: track.artists,
    album: track.album ?? null,
    durationMs: track.durationMs ?? null,
    url: track.url ?? null,
    imageUrl: track.imageUrl ?? null,
  };
}

export function toMigrationJobDto(job: MigrationJob, targetIsSandbox = false): MigrationJobDto {
  return {
    id: job.id,
    status: job.status,
    sourcePlatform: job.sourcePlatform,
    targetPlatform: job.targetPlatform,
    sourcePlaylistName: job.sourcePlaylistName,
    targetPlaylistName: job.targetPlaylistName,
    targetMode: job.targetMode,
    targetVisibility: job.targetVisibility,
    reviewMode: job.reviewMode,
    targetPlaylistUrl: playlistUrl(job.targetPlatform, job.targetPlaylistId, targetIsSandbox),
    totalTracks: job.totalTracks,
    processedTracks: job.processedTracks,
    addedTracks: job.addedTracks,
    alternativeMatches: job.alternativeMatches,
    alreadyPresent: job.alreadyPresent,
    needsReview: job.needsReview,
    notFound: job.notFound,
    skipped: job.skipped,
    failed: job.failed,
    errorCode: job.errorCode,
    errorMessage: job.errorMessage,
    resumeAt: iso(job.resumeAt),
    createdAt: job.createdAt.toISOString(),
    startedAt: iso(job.startedAt),
    completedAt: iso(job.completedAt),
  };
}

function toCandidateDto(candidate: StoredCandidate): CandidateDto {
  return {
    track: toTrackDto(candidate.track),
    score: candidate.score,
    confidence: candidate.confidence,
    versionDiff: candidate.breakdown?.versionDiff ?? [],
  };
}

export function toMigrationItemDto(item: MigrationItem): MigrationItemDto {
  const candidates = (item.candidates as unknown as StoredCandidate[] | null) ?? [];
  const target = item.targetTrack as unknown as NormalizedTrack | null;
  return {
    id: item.id,
    position: item.position,
    status: item.status,
    source: toTrackDto(item.sourceTrack as unknown as NormalizedTrack),
    target: target ? toTrackDto(target) : null,
    matchScore: item.matchScore,
    matchMethod: item.matchMethod,
    candidates: candidates.map(toCandidateDto),
    errorMessage: item.errorMessage,
  };
}

export function toSyncSummaryDto(sync: PlaylistSync, counts: { linked: number; unmatched: number }): SyncSummaryDto {
  return {
    id: sync.id,
    name: sync.name,
    status: sync.status,
    direction: sync.direction,
    platformA: sync.platformA,
    playlistAId: sync.playlistAId,
    playlistAName: sync.playlistAName,
    platformB: sync.platformB,
    playlistBId: sync.playlistBId,
    playlistBName: sync.playlistBName,
    intervalMinutes: sync.intervalMinutes,
    propagateRemovals: sync.propagateRemovals,
    lastSyncedAt: iso(sync.lastSyncedAt),
    nextRunAt: sync.nextRunAt.toISOString(),
    lastError: sync.lastError,
    linkedTracks: counts.linked,
    unmatchedTracks: counts.unmatched,
    createdAt: sync.createdAt.toISOString(),
  };
}

export function toSyncEventDto(event: SyncEvent): SyncEventDto {
  return {
    id: event.id,
    type: event.type,
    status: event.status,
    actor: event.actor,
    side: event.side,
    trackLabel: event.trackLabel,
    errorMessage: event.errorMessage,
    createdAt: event.createdAt.toISOString(),
  };
}

export function toSyncRunDto(run: SyncHistory): SyncRunDto {
  return {
    id: run.id,
    status: run.status,
    startedAt: run.startedAt.toISOString(),
    finishedAt: iso(run.finishedAt),
    addedToA: run.addedToA,
    addedToB: run.addedToB,
    removedFromA: run.removedFromA,
    removedFromB: run.removedFromB,
    linked: run.linked,
    unmatched: run.unmatched,
    errors: run.errors,
    errorMessage: run.errorMessage,
  };
}

export function toNotificationDto(notification: Notification): NotificationDto {
  return {
    id: notification.id,
    type: notification.type,
    title: notification.title,
    body: notification.body,
    href: notification.href,
    readAt: iso(notification.readAt),
    createdAt: notification.createdAt.toISOString(),
  };
}
