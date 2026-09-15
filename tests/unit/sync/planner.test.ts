import { describe, expect, it } from "vitest";
import type { PlaylistEntry } from "@/domain/music";
import { diffPlaylist, planSyncCycle, reconcilePendingOperations } from "@/server/sync/planner";
import type { LedgerEntry, SyncOperation } from "@/server/sync/types";
import { spotifyTrack, youtubeTrack } from "../../helpers/fixtures";

const now = new Date("2026-09-14T12:00:00Z");

function aEntry(id: string, ref = `spotify:track:${id}`): PlaylistEntry {
  return { itemRef: ref, position: 0, track: spotifyTrack({ externalId: id, uri: `spotify:track:${id}` }) };
}

function bEntry(id: string, ref = `item_${id}`): PlaylistEntry {
  return { itemRef: ref, position: 0, track: youtubeTrack({ externalId: id }) };
}

function linked(id: string, keyA: string, keyB: string, overrides: Partial<LedgerEntry> = {}): LedgerEntry {
  return {
    id,
    state: "LINKED",
    origin: "A",
    keyA,
    refA: `spotify:track:${keyA}`,
    presentA: true,
    trackA: spotifyTrack({ externalId: keyA }),
    keyB,
    refB: `item_${keyB}`,
    presentB: true,
    trackB: youtubeTrack({ externalId: keyB }),
    generation: 0,
    matchScore: 100,
    matchAttempts: 0,
    nextMatchAttemptAt: null,
    ...overrides,
  };
}

describe("diffPlaylist", () => {
  it("returns additions and removals as set differences", () => {
    const diff = diffPlaylist(new Set(["a", "b"]), [aEntry("b"), aEntry("c"), aEntry("c")]);
    expect(diff.added.map((e) => e.track.externalId)).toEqual(["c"]);
    expect(diff.removedKeys).toEqual(["a"]);
  });
});

describe("planSyncCycle", () => {
  it("does not treat tracks the system wrote as user additions (loop prevention)", () => {
    // The system added y1 to B in a previous cycle; the ledger already records it.
    const ledger = [linked("e1", "s1", "y1", { origin: "A" })];
    const plan = planSyncCycle({ ledger, current: { A: [aEntry("s1")], B: [bEntry("y1")] }, now });
    expect(plan).toEqual({ additions: [], removals: [], refUpdates: [], retries: [] });
  });

  it("detects user additions and removals on both sides", () => {
    const ledger = [linked("e1", "s1", "y1"), linked("e2", "s2", "y2")];
    const plan = planSyncCycle({
      ledger,
      current: { A: [aEntry("s1"), aEntry("s3")], B: [bEntry("y1"), bEntry("y2"), bEntry("y9")] },
      now,
    });
    expect(plan.additions.map((a) => [a.side, a.entry.track.externalId])).toEqual([
      ["A", "s3"],
      ["B", "y9"],
    ]);
    expect(plan.removals).toEqual([{ side: "A", entryId: "e2" }]);
  });

  it("marks re-added tracks with their existing ledger entry", () => {
    const ledger = [linked("e1", "s1", "y1", { presentA: false, presentB: false, state: "REMOVED" })];
    const plan = planSyncCycle({ ledger, current: { A: [aEntry("s1")], B: [] }, now });
    expect(plan.additions).toEqual([{ side: "A", entry: aEntry("s1"), existingEntryId: "e1" }]);
  });

  it("tracks item reference changes without treating them as changes", () => {
    const ledger = [linked("e1", "s1", "y1")];
    const plan = planSyncCycle({ ledger, current: { A: [aEntry("s1")], B: [bEntry("y1", "item_new")] }, now });
    expect(plan.refUpdates).toEqual([{ side: "B", entryId: "e1", ref: "item_new" }]);
    expect(plan.additions).toHaveLength(0);
  });

  it("schedules retries only when due", () => {
    const due = linked("due", "s1", "", { keyB: null, presentB: false, state: "UNMATCHED", nextMatchAttemptAt: new Date("2026-09-14T11:00:00Z") });
    const later = linked("later", "s2", "", { keyB: null, presentB: false, state: "UNMATCHED", nextMatchAttemptAt: new Date("2026-09-15T00:00:00Z") });
    const gaveUp = linked("gaveup", "s3", "", { keyB: null, presentB: false, state: "UNMATCHED", nextMatchAttemptAt: null });
    const plan = planSyncCycle({ ledger: [due, later, gaveUp], current: { A: [aEntry("s1"), aEntry("s2"), aEntry("s3")], B: [] }, now });
    expect(plan.retries).toEqual([{ fromSide: "A", entryId: "due" }]);
  });
});

describe("reconcilePendingOperations", () => {
  const op = (overrides: Partial<SyncOperation>): SyncOperation => ({
    id: "op1",
    idempotencyKey: "k",
    type: "ADD",
    side: "B",
    syncItemId: "e1",
    targetKey: "y1",
    status: "PENDING",
    ...overrides,
  });
  const pendingEntry = linked("e1", "s1", "", { keyB: null, refB: null, presentB: false, trackB: null, state: "PENDING_MATCH" });

  it("confirms an ADD that reached the platform before the crash", () => {
    const result = reconcilePendingOperations([pendingEntry], [op({})], { A: [aEntry("s1")], B: [bEntry("y1")] });
    expect(result.operationResults).toEqual([{ operationId: "op1", status: "APPLIED" }]);
    expect(result.entryPatches[0]!.patch).toMatchObject({ keyB: "y1", presentB: true, state: "LINKED" });
  });

  it("abandons an ADD that never reached the platform", () => {
    const result = reconcilePendingOperations([pendingEntry], [op({})], { A: [aEntry("s1")], B: [] });
    expect(result.operationResults).toEqual([{ operationId: "op1", status: "ABANDONED" }]);
    expect(result.entryPatches).toHaveLength(0);
  });

  it("confirms a REMOVE when the track is gone", () => {
    const result = reconcilePendingOperations([linked("e1", "s1", "y1")], [op({ type: "REMOVE" })], { A: [], B: [] });
    expect(result.operationResults[0]!.status).toBe("APPLIED");
    expect(result.entryPatches[0]!.patch).toMatchObject({ presentB: false, state: "REMOVED" });
  });
});
