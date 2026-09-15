import type { NormalizedTrack, Visibility } from "@/domain/music";
import type { Platform } from "@/domain/platform";
import type { MatchConfidence, ScoreBreakdown } from "../matching/scorer";
import type { MatchMethod } from "../matching/track-matcher";

export type MigrationStatus = "QUEUED" | "RUNNING" | "WAITING_QUOTA" | "COMPLETED" | "FAILED" | "CANCELLED";

export type MigrationReviewMode = "REVIEW" | "AUTO_ACCEPT";

export type MigrationItemStatus =
  | "PENDING"
  | "MATCHED"
  | "ADDED"
  | "ALREADY_PRESENT"
  | "NEEDS_REVIEW"
  | "NOT_FOUND"
  | "SKIPPED"
  | "FAILED";

export interface StoredCandidate {
  track: NormalizedTrack;
  score: number;
  confidence: MatchConfidence;
  breakdown: ScoreBreakdown;
}

export interface MigrationJobRecord {
  id: string;
  userId: string;
  sourceConnectionId: string | null;
  targetConnectionId: string | null;
  sourcePlatform: Platform;
  targetPlatform: Platform;
  sourcePlaylistId: string;
  sourcePlaylistName: string;
  targetMode: "NEW" | "EXISTING";
  targetPlaylistId: string | null;
  targetPlaylistName: string;
  targetDescription: string | null;
  targetVisibility: Visibility;
  /** REVIEW: uncertain matches wait for the user. AUTO_ACCEPT: the best candidate is used right away. */
  reviewMode: MigrationReviewMode;
  status: MigrationStatus;
  runCount: number;
  startedAt: Date | null;
}

export interface MigrationItemRecord {
  id: string;
  position: number;
  sourceTrack: NormalizedTrack;
  /** When the track was added to the source playlist, if the platform reports it. */
  sourceAddedAt: Date | null;
  status: MigrationItemStatus;
  matchScore: number | null;
  matchMethod: MatchMethod | null;
  targetTrack: NormalizedTrack | null;
  targetItemRef: string | null;
  candidates: StoredCandidate[] | null;
  errorCode: string | null;
  errorMessage: string | null;
  attempts: number;
}

export interface MigrationCounters {
  totalTracks: number;
  processedTracks: number;
  addedTracks: number;
  alternativeMatches: number;
  alreadyPresent: number;
  needsReview: number;
  notFound: number;
  skipped: number;
  failed: number;
}

export type MigrationJobPatch = Partial<MigrationCounters> & {
  status?: MigrationStatus;
  targetPlaylistId?: string;
  startedAt?: Date;
  completedAt?: Date | null;
  resumeAt?: Date | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  runCount?: number;
};

export type MigrationItemPatch = Partial<
  Pick<
    MigrationItemRecord,
    "status" | "matchScore" | "matchMethod" | "targetTrack" | "targetItemRef" | "candidates" | "errorCode" | "errorMessage" | "attempts"
  >
>;

export type MigrationNotificationType =
  | "MIGRATION_COMPLETED"
  | "MIGRATION_NEEDS_REVIEW"
  | "MIGRATION_PAUSED"
  | "MIGRATION_FAILED";

export interface MigrationStore {
  getJob(jobId: string): Promise<MigrationJobRecord | null>;
  updateJob(jobId: string, patch: MigrationJobPatch): Promise<void>;
  countItems(jobId: string): Promise<number>;
  /** Idempotent: positions that already exist are ignored. */
  createItems(jobId: string, items: Array<{ position: number; sourceTrack: NormalizedTrack; sourceAddedAt?: Date | null }>): Promise<void>;
  /** Items ordered by position. */
  listItems(jobId: string, statuses: MigrationItemStatus[], limit: number): Promise<MigrationItemRecord[]>;
  updateItem(itemId: string, patch: MigrationItemPatch): Promise<void>;
  summarize(jobId: string): Promise<MigrationCounters>;
  notify(input: { userId: string; type: MigrationNotificationType; title: string; body: string; href: string }): Promise<void>;
}

const HIGH_CONFIDENCE = 90;

/** "Alternative" = added, but not a very reliable automatic match (probable, AI-assisted or picked by the user). */
export function isAlternativeMatch(item: Pick<MigrationItemRecord, "status" | "matchScore" | "matchMethod">): boolean {
  return (
    item.status === "ADDED" &&
    (item.matchMethod === "USER" || item.matchMethod === "AI" || (item.matchScore ?? 0) < HIGH_CONFIDENCE)
  );
}

export function computeCounters(items: ReadonlyArray<Pick<MigrationItemRecord, "status" | "matchScore" | "matchMethod">>): MigrationCounters {
  const counters: MigrationCounters = {
    totalTracks: items.length,
    processedTracks: 0,
    addedTracks: 0,
    alternativeMatches: 0,
    alreadyPresent: 0,
    needsReview: 0,
    notFound: 0,
    skipped: 0,
    failed: 0,
  };
  for (const item of items) {
    if (item.status !== "PENDING" && item.status !== "MATCHED") counters.processedTracks++;
    switch (item.status) {
      case "ADDED":
        if (isAlternativeMatch(item)) counters.alternativeMatches++;
        else counters.addedTracks++;
        break;
      case "ALREADY_PRESENT":
        counters.alreadyPresent++;
        break;
      case "NEEDS_REVIEW":
        counters.needsReview++;
        break;
      case "NOT_FOUND":
        counters.notFound++;
        break;
      case "SKIPPED":
        counters.skipped++;
        break;
      case "FAILED":
        counters.failed++;
        break;
    }
  }
  return counters;
}
