import type { PlaylistEntry } from "@/domain/music";
import { sideOf, type LedgerEntry, type LedgerEntryData, type Side, type SyncOperation, sidePatch } from "./types";

/** Tracks are compared by platform track id; a playlist is treated as a set of tracks. */
export function trackKey(entry: PlaylistEntry): string {
  return entry.track.externalId;
}

export function indexByKey(entries: readonly PlaylistEntry[]): Map<string, PlaylistEntry> {
  const map = new Map<string, PlaylistEntry>();
  for (const entry of entries) if (!map.has(trackKey(entry))) map.set(trackKey(entry), entry);
  return map;
}

export interface PlaylistDiff {
  added: PlaylistEntry[];
  removedKeys: string[];
}

/** Set difference between the last known keys and the current playlist contents. */
export function diffPlaylist(previousKeys: ReadonlySet<string>, current: readonly PlaylistEntry[]): PlaylistDiff {
  const currentByKey = indexByKey(current);
  const added = [...currentByKey.entries()].filter(([key]) => !previousKeys.has(key)).map(([, entry]) => entry);
  const removedKeys = [...previousKeys].filter((key) => !currentByKey.has(key));
  return { added, removedKeys };
}

export interface ReconciliationResult {
  entryPatches: Array<{ entryId: string; patch: Partial<LedgerEntryData> }>;
  operationResults: Array<{ operationId: string; status: "APPLIED" | "ABANDONED" }>;
}

/**
 * Resolves operations left PENDING by an interrupted run (crash between the platform write
 * and the ledger update) by looking at the actual playlist contents. This is what keeps
 * the engine from repeating a write that already happened.
 */
export function reconcilePendingOperations(
  ledger: readonly LedgerEntry[],
  operations: readonly SyncOperation[],
  current: Record<Side, readonly PlaylistEntry[]>,
): ReconciliationResult {
  const result: ReconciliationResult = { entryPatches: [], operationResults: [] };
  const entries = new Map(ledger.map((e) => [e.id, e]));
  const byKey = { A: indexByKey(current.A), B: indexByKey(current.B) };

  for (const operation of operations) {
    const entry = entries.get(operation.syncItemId);
    if (!entry) {
      result.operationResults.push({ operationId: operation.id, status: "ABANDONED" });
      continue;
    }
    const found = operation.targetKey ? byKey[operation.side].get(operation.targetKey) : undefined;

    if (operation.type === "ADD") {
      if (found) {
        result.entryPatches.push({
          entryId: entry.id,
          patch: { ...sidePatch(operation.side, { key: trackKey(found), ref: found.itemRef, present: true, track: found.track }), state: "LINKED" },
        });
        result.operationResults.push({ operationId: operation.id, status: "APPLIED" });
      } else {
        result.operationResults.push({ operationId: operation.id, status: "ABANDONED" });
      }
      continue;
    }

    // REMOVE
    if (!found) {
      result.entryPatches.push({ entryId: entry.id, patch: { ...sidePatch(operation.side, { present: false }), state: "REMOVED" } });
      result.operationResults.push({ operationId: operation.id, status: "APPLIED" });
    } else {
      result.operationResults.push({ operationId: operation.id, status: "ABANDONED" });
    }
  }
  return result;
}

export interface PlannedAddition {
  side: Side;
  entry: PlaylistEntry;
  /** Set when the track was previously known on this side (removed earlier, now re-added). */
  existingEntryId?: string;
}

export interface SyncPlan {
  additions: PlannedAddition[];
  removals: Array<{ side: Side; entryId: string }>;
  refUpdates: Array<{ side: Side; entryId: string; ref: string }>;
  /** Entries present on exactly one side that still need a counterpart (retries). */
  retries: Array<{ fromSide: Side; entryId: string }>;
}

/**
 * Pure planning step. Compares each side's current contents with the ledger, which already
 * contains every write the system made. Therefore a track the system added to B is *known*
 * on B and is never mistaken for a user addition — the core loop-prevention guarantee.
 */
export function planSyncCycle(input: {
  ledger: readonly LedgerEntry[];
  current: Record<Side, readonly PlaylistEntry[]>;
  now: Date;
}): SyncPlan {
  const plan: SyncPlan = { additions: [], removals: [], refUpdates: [], retries: [] };
  const removedEntryIds = new Set<string>();

  for (const side of ["A", "B"] as const) {
    const currentByKey = indexByKey(input.current[side]);
    const ledgerByKey = new Map<string, LedgerEntry>();
    for (const entry of input.ledger) {
      const view = sideOf(entry, side);
      if (!view.key) continue;
      const existing = ledgerByKey.get(view.key);
      // Prefer the entry currently marked present when a key appears more than once.
      if (!existing || (!sideOf(existing, side).present && view.present)) ledgerByKey.set(view.key, entry);
    }

    for (const entry of input.ledger) {
      const view = sideOf(entry, side);
      if (!view.key || !view.present) continue;
      const found = currentByKey.get(view.key);
      if (!found) {
        plan.removals.push({ side, entryId: entry.id });
        removedEntryIds.add(entry.id);
      } else if (found.itemRef !== view.ref) {
        plan.refUpdates.push({ side, entryId: entry.id, ref: found.itemRef });
      }
    }

    for (const [key, playlistEntry] of currentByKey) {
      const known = ledgerByKey.get(key);
      if (!known) plan.additions.push({ side, entry: playlistEntry });
      else if (!sideOf(known, side).present) plan.additions.push({ side, entry: playlistEntry, existingEntryId: known.id });
    }
  }

  for (const entry of input.ledger) {
    if (removedEntryIds.has(entry.id)) continue;
    const needsRetry =
      entry.state === "PENDING_MATCH" ||
      (entry.state === "UNMATCHED" && entry.nextMatchAttemptAt !== null && entry.nextMatchAttemptAt <= input.now);
    if (!needsRetry) continue;
    if (entry.presentA && !entry.presentB) plan.retries.push({ fromSide: "A", entryId: entry.id });
    else if (entry.presentB && !entry.presentA) plan.retries.push({ fromSide: "B", entryId: entry.id });
  }

  return plan;
}
