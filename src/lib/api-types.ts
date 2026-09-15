/**
 * JSON shapes exchanged between the API and the UI. Client-safe: no server imports.
 * Tokens and other secrets are never part of these types.
 */
import type { PlaylistEntry, PlaylistSummary, Visibility } from "@/domain/music";
import type { Platform } from "@/domain/platform";

export type ConnectionStatus = "ACTIVE" | "REAUTH_REQUIRED" | "REVOKED";

export interface ConnectionDto {
  id: string;
  platform: Platform;
  status: ConnectionStatus;
  displayName: string;
  avatarUrl: string | null;
  isSandbox: boolean;
  connectedAt: string;
  scopes: string[];
  lastError: string | null;
}

export interface PlatformDto {
  id: Platform;
  name: string;
  slug: string;
  available: boolean;
  roadmap?: string;
  description: string;
  /** Server has credentials for this platform (or sandbox mode is active). */
  configured: boolean;
  connection: ConnectionDto | null;
}

export type PlaylistDto = PlaylistSummary;

export interface PlaylistListDto {
  playlists: PlaylistDto[];
  /** True when live data could not be fetched and cached data is shown. */
  stale: boolean;
  notice: string | null;
}

export interface PlaylistDetailDto {
  playlist: PlaylistDto;
  tracks: PlaylistEntry[];
}

export interface TrackDto {
  platform: Platform;
  externalId: string;
  title: string;
  artists: string[];
  album: string | null;
  durationMs: number | null;
  url: string | null;
  imageUrl: string | null;
}

export type MatchConfidenceDto = "HIGH" | "PROBABLE" | "UNCERTAIN" | "LOW";

export interface CandidateDto {
  track: TrackDto;
  score: number;
  confidence: MatchConfidenceDto;
  versionDiff: string[];
}

export type MigrationStatusDto = "QUEUED" | "RUNNING" | "WAITING_QUOTA" | "COMPLETED" | "FAILED" | "CANCELLED";
export type MigrationItemStatusDto =
  | "PENDING"
  | "MATCHED"
  | "ADDED"
  | "ALREADY_PRESENT"
  | "NEEDS_REVIEW"
  | "NOT_FOUND"
  | "SKIPPED"
  | "FAILED";

export interface MigrationJobDto {
  id: string;
  status: MigrationStatusDto;
  sourcePlatform: Platform;
  targetPlatform: Platform;
  sourcePlaylistName: string;
  targetPlaylistName: string;
  targetMode: "NEW" | "EXISTING";
  targetVisibility: Visibility;
  reviewMode: "REVIEW" | "AUTO_ACCEPT";
  targetPlaylistUrl: string | null;
  totalTracks: number;
  processedTracks: number;
  addedTracks: number;
  alternativeMatches: number;
  alreadyPresent: number;
  needsReview: number;
  notFound: number;
  skipped: number;
  failed: number;
  errorCode: string | null;
  errorMessage: string | null;
  resumeAt: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface MigrationItemDto {
  id: string;
  position: number;
  status: MigrationItemStatusDto;
  source: TrackDto;
  target: TrackDto | null;
  matchScore: number | null;
  matchMethod: string | null;
  candidates: CandidateDto[];
  errorMessage: string | null;
}

export interface MigrationDetailDto {
  job: MigrationJobDto;
  items: MigrationItemDto[];
}

export type SyncStatusDto = "ACTIVE" | "PAUSED" | "ERROR";
export type SyncDirectionDto = "BIDIRECTIONAL" | "A_TO_B" | "B_TO_A";

export interface SyncSummaryDto {
  id: string;
  name: string;
  status: SyncStatusDto;
  direction: SyncDirectionDto;
  platformA: Platform;
  playlistAId: string;
  playlistAName: string;
  platformB: Platform;
  playlistBId: string;
  playlistBName: string;
  intervalMinutes: number;
  propagateRemovals: boolean;
  lastSyncedAt: string | null;
  nextRunAt: string;
  lastError: string | null;
  linkedTracks: number;
  unmatchedTracks: number;
  createdAt: string;
}

export interface SyncEventDto {
  id: string;
  type: "ADD" | "REMOVE" | "LINK" | "UNMATCHED" | "ERROR";
  status: "PENDING" | "APPLIED" | "FAILED" | "SKIPPED" | "ABANDONED";
  actor: "USER" | "SYSTEM";
  side: "A" | "B" | null;
  trackLabel: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface SyncRunDto {
  id: string;
  status: "RUNNING" | "COMPLETED" | "SKIPPED" | "PARTIAL" | "FAILED";
  startedAt: string;
  finishedAt: string | null;
  addedToA: number;
  addedToB: number;
  removedFromA: number;
  removedFromB: number;
  linked: number;
  unmatched: number;
  errors: number;
  errorMessage: string | null;
}

export interface SyncDetailDto {
  sync: SyncSummaryDto & { consecutiveFailures: number; isSandbox: boolean };
  events: SyncEventDto[];
  runs: SyncRunDto[];
  unmatched: Array<{ id: string; side: "A" | "B"; label: string; attempts: number; nextAttemptAt: string | null }>;
}

export interface NotificationDto {
  id: string;
  type: string;
  title: string;
  body: string;
  href: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface QuotaUsageDto {
  bucket: string;
  used: number;
  limit: number;
  resetsAt: string;
}

export interface SessionUserDto {
  id: string;
  name: string;
  email: string | null;
  avatarUrl: string | null;
  isSandbox: boolean;
  autoAcceptThreshold: number;
  aiAssistEnabled: boolean;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    issues?: Array<{ path: string; message: string }>;
    details?: Record<string, unknown>;
  };
}
