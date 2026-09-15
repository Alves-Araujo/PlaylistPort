import type { NormalizedTrack } from "@/domain/music";
import type { Platform } from "@/domain/platform";

export type Side = "A" | "B";
export type SyncDirection = "BIDIRECTIONAL" | "A_TO_B" | "B_TO_A";
export type LedgerState = "LINKED" | "PENDING_MATCH" | "UNMATCHED" | "REMOVED";
export type OperationType = "ADD" | "REMOVE";
export type OperationStatus = "PENDING" | "APPLIED" | "FAILED" | "ABANDONED";

export function otherSide(side: Side): Side {
  return side === "A" ? "B" : "A";
}

/** One logical track shared by both playlists. */
export interface LedgerEntry {
  id: string;
  state: LedgerState;
  origin: Side;
  keyA: string | null;
  refA: string | null;
  presentA: boolean;
  trackA: NormalizedTrack | null;
  keyB: string | null;
  refB: string | null;
  presentB: boolean;
  trackB: NormalizedTrack | null;
  generation: number;
  matchScore: number | null;
  matchAttempts: number;
  nextMatchAttemptAt: Date | null;
}

export type LedgerEntryData = Omit<LedgerEntry, "id">;

export interface SideView {
  key: string | null;
  ref: string | null;
  present: boolean;
  track: NormalizedTrack | null;
}

export function sideOf(entry: LedgerEntry, side: Side): SideView {
  return side === "A"
    ? { key: entry.keyA, ref: entry.refA, present: entry.presentA, track: entry.trackA }
    : { key: entry.keyB, ref: entry.refB, present: entry.presentB, track: entry.trackB };
}

export function sidePatch(side: Side, view: Partial<SideView>): Partial<LedgerEntryData> {
  const patch: Partial<LedgerEntryData> = {};
  if (side === "A") {
    if (view.key !== undefined) patch.keyA = view.key;
    if (view.ref !== undefined) patch.refA = view.ref;
    if (view.present !== undefined) patch.presentA = view.present;
    if (view.track !== undefined) patch.trackA = view.track;
  } else {
    if (view.key !== undefined) patch.keyB = view.key;
    if (view.ref !== undefined) patch.refB = view.ref;
    if (view.present !== undefined) patch.presentB = view.present;
    if (view.track !== undefined) patch.trackB = view.track;
  }
  return patch;
}

/** A system write, recorded as PENDING before the platform call. */
export interface SyncOperation {
  id: string;
  idempotencyKey: string;
  type: OperationType;
  /** Side where the operation is applied. */
  side: Side;
  syncItemId: string;
  targetKey: string | null;
  status: OperationStatus;
}

export interface SyncConfig {
  id: string;
  userId: string;
  status: "ACTIVE" | "PAUSED" | "ERROR";
  direction: SyncDirection;
  propagateRemovals: boolean;
  intervalMinutes: number;
  platformA: Platform;
  playlistAId: string;
  platformB: Platform;
  playlistBId: string;
  snapshotTokenA: string | null;
  snapshotTokenB: string | null;
  lastSyncedAt: Date | null;
  consecutiveFailures: number;
}

export interface SyncRunCounters {
  addedToA: number;
  addedToB: number;
  removedFromA: number;
  removedFromB: number;
  linked: number;
  unmatched: number;
  errors: number;
}

export type SyncRunStatus = "COMPLETED" | "SKIPPED" | "PARTIAL" | "FAILED";

export interface SyncRunResult extends SyncRunCounters {
  status: SyncRunStatus;
  fetchedA: boolean;
  fetchedB: boolean;
  errorCode?: string | null;
  errorMessage?: string | null;
}

export interface RecordEventInput {
  syncId: string;
  runId: string;
  type: "ADD" | "REMOVE" | "LINK" | "UNMATCHED" | "ERROR";
  actor: "USER" | "SYSTEM";
  status: "APPLIED" | "SKIPPED" | "FAILED";
  side?: Side;
  syncItemId?: string;
  trackLabel?: string;
  detail?: Record<string, unknown>;
  errorCode?: string;
  errorMessage?: string;
}

export interface BeginOperationInput {
  syncId: string;
  runId: string;
  idempotencyKey: string;
  type: OperationType;
  side: Side;
  syncItemId: string;
  targetKey: string | null;
  trackLabel?: string;
}

export interface SyncStatePatch {
  status?: SyncConfig["status"];
  snapshotTokenA?: string | null;
  snapshotTokenB?: string | null;
  lastSyncedAt?: Date;
  nextRunAt?: Date;
  consecutiveFailures?: number;
  lastErrorCode?: string | null;
  lastError?: string | null;
}

/** Persistence port for the sync engine (Prisma in production, in-memory in tests). */
export interface SyncStore {
  getSync(syncId: string): Promise<SyncConfig | null>;
  listLedger(syncId: string): Promise<LedgerEntry[]>;
  createEntry(syncId: string, data: LedgerEntryData): Promise<LedgerEntry>;
  updateEntry(entryId: string, patch: Partial<LedgerEntryData>): Promise<LedgerEntry>;
  listPendingOperations(syncId: string): Promise<SyncOperation[]>;
  /**
   * Creates (or re-opens a FAILED/ABANDONED) operation. Returns null when an operation with
   * the same idempotency key is already APPLIED or PENDING — the write must not happen again.
   */
  beginOperation(input: BeginOperationInput): Promise<SyncOperation | null>;
  completeOperation(operationId: string, result: { status: Exclude<OperationStatus, "PENDING">; errorCode?: string; errorMessage?: string }): Promise<void>;
  recordEvent(input: RecordEventInput): Promise<void>;
  startRun(syncId: string): Promise<string>;
  finishRun(runId: string, result: SyncRunResult): Promise<void>;
  updateSync(syncId: string, patch: SyncStatePatch): Promise<void>;
}
