import { beforeEach, describe, expect, it } from "vitest";
import { QuotaExceededError } from "@/domain/errors";
import { TrackMatcher } from "@/server/matching/track-matcher";
import { SANDBOX_SPOTIFY_TRACKS, SANDBOX_YOUTUBE_TRACKS, sandboxSpotifyId, sandboxYouTubeId } from "@/server/platforms/sandbox/catalog";
import type { SandboxAdapter } from "@/server/platforms/sandbox/sandbox-adapter";
import { InMemorySyncStore } from "@/server/sync/in-memory-sync-store";
import { SyncEngine } from "@/server/sync/sync-engine";
import type { SyncConfig } from "@/server/sync/types";
import { createSandboxPair } from "../../helpers/fixtures";

const SPOTIFY_PLAYLIST = "sbpl_sunday_coffee";
const YOUTUBE_PLAYLIST = "sbpl_weekend_chill";

function spotifyById(key: string) {
  return SANDBOX_SPOTIFY_TRACKS.find((t) => t.externalId === sandboxSpotifyId(key))!;
}

function youtubeById(key: string, variant: "topic" | "official") {
  return SANDBOX_YOUTUBE_TRACKS.find((t) => t.externalId === sandboxYouTubeId(key, variant))!;
}

describe("SyncEngine", () => {
  let store: InMemorySyncStore;
  let spotify: SandboxAdapter;
  let youtube: SandboxAdapter;
  let clock: { now: () => Date };
  let current: Date;

  function engine(overrides: Partial<SyncConfig> = {}) {
    store.syncs.set("sync1", { ...store.syncs.get("sync1")!, ...overrides });
    return new SyncEngine({ store, adapters: { A: spotify, B: youtube }, matcher: new TrackMatcher(), clock });
  }

  const ids = async (adapter: SandboxAdapter, playlistId: string) =>
    (await adapter.getPlaylistTracks(playlistId)).map((e) => e.track.externalId);

  beforeEach(() => {
    ({ spotify, youtube } = createSandboxPair());
    store = new InMemorySyncStore();
    current = new Date("2026-09-14T12:00:00Z");
    clock = { now: () => current };
    store.syncs.set("sync1", {
      id: "sync1",
      userId: "user1",
      status: "ACTIVE",
      direction: "BIDIRECTIONAL",
      propagateRemovals: true,
      intervalMinutes: 60,
      platformA: "SPOTIFY",
      playlistAId: SPOTIFY_PLAYLIST,
      platformB: "YOUTUBE",
      playlistBId: YOUTUBE_PLAYLIST,
      snapshotTokenA: null,
      snapshotTokenB: null,
      lastSyncedAt: null,
      consecutiveFailures: 0,
    });
  });

  it("merges both playlists on the first run, linking tracks that already exist on both sides", async () => {
    const outcome = await engine().runCycle("sync1");

    expect(outcome.status).toBe("COMPLETED");
    expect(outcome.counters.linked).toBe(2); // saltwater-hymns, lanterns
    expect(outcome.counters.addedToB).toBe(4);
    expect(outcome.counters.addedToA).toBe(3);
    expect(outcome.counters.unmatched).toBe(2); // YouTube-only songs

    const spotifyIds = await ids(spotify, SPOTIFY_PLAYLIST);
    const youtubeIds = await ids(youtube, YOUTUBE_PLAYLIST);
    expect(new Set(spotifyIds).size).toBe(spotifyIds.length);
    expect(new Set(youtubeIds).size).toBe(youtubeIds.length);
    expect(spotifyIds).toHaveLength(9);
    expect(youtubeIds).toHaveLength(11);
  });

  it("is idempotent: a second run with no user changes performs no writes (no sync loop)", async () => {
    await engine().runCycle("sync1");
    const operationsAfterFirst = store.operations.size;
    const before = { a: await ids(spotify, SPOTIFY_PLAYLIST), b: await ids(youtube, YOUTUBE_PLAYLIST) };

    for (let i = 0; i < 3; i++) {
      current = new Date(current.getTime() + 60 * 60_000);
      const outcome = await engine().runCycle("sync1");
      expect(outcome.counters).toEqual({ addedToA: 0, addedToB: 0, removedFromA: 0, removedFromB: 0, linked: 0, unmatched: 0, errors: 0 });
    }

    expect(store.operations.size).toBe(operationsAfterFirst);
    expect(await ids(spotify, SPOTIFY_PLAYLIST)).toEqual(before.a);
    expect(await ids(youtube, YOUTUBE_PLAYLIST)).toEqual(before.b);
  });

  it("propagates a user addition once, in one direction only", async () => {
    await engine().runCycle("sync1");
    await spotify.addTracks(SPOTIFY_PLAYLIST, [spotifyById("signal-fire")]);

    const outcome = await engine().runCycle("sync1");
    expect(outcome.counters.addedToB).toBe(1);
    expect(outcome.counters.addedToA).toBe(0);
    expect(await ids(youtube, YOUTUBE_PLAYLIST)).toContain(sandboxYouTubeId("signal-fire", "topic"));

    const sizeA = (await ids(spotify, SPOTIFY_PLAYLIST)).length;
    const next = await engine().runCycle("sync1");
    expect(next.counters.addedToA + next.counters.addedToB).toBe(0);
    expect(await ids(spotify, SPOTIFY_PLAYLIST)).toHaveLength(sizeA);
  });

  it("propagates removals and does not resurrect removed tracks", async () => {
    await engine().runCycle("sync1");
    const coldCoffeeVideo = (await youtube.getPlaylistTracks(YOUTUBE_PLAYLIST)).find(
      (e) => e.track.externalId === sandboxYouTubeId("cold-coffee", "topic"),
    )!;
    await youtube.removeTracks(YOUTUBE_PLAYLIST, [coldCoffeeVideo]);

    const outcome = await engine().runCycle("sync1");
    expect(outcome.counters.removedFromA).toBe(1);
    expect(await ids(spotify, SPOTIFY_PLAYLIST)).not.toContain(sandboxSpotifyId("cold-coffee"));

    const next = await engine().runCycle("sync1");
    expect(next.counters).toMatchObject({ addedToA: 0, addedToB: 0, removedFromA: 0, removedFromB: 0 });
    expect(await ids(youtube, YOUTUBE_PLAYLIST)).not.toContain(sandboxYouTubeId("cold-coffee", "topic"));
  });

  it("keeps the other side untouched when removal propagation is disabled", async () => {
    await engine().runCycle("sync1");
    await spotify.removeTracks(SPOTIFY_PLAYLIST, [{ itemRef: `spotify:track:${sandboxSpotifyId("lanterns")}` }]);

    const outcome = await engine({ propagateRemovals: false }).runCycle("sync1");
    expect(outcome.counters.removedFromB).toBe(0);
    expect(await ids(youtube, YOUTUBE_PLAYLIST)).toContain(sandboxYouTubeId("lanterns", "topic"));

    const next = await engine({ propagateRemovals: false }).runCycle("sync1");
    expect(next.counters.addedToA).toBe(0); // not re-added to Spotify either
  });

  it("links instead of duplicating when the user adds the same song on both sides", async () => {
    await engine().runCycle("sync1");
    await spotify.addTracks(SPOTIFY_PLAYLIST, [spotifyById("summer-reruns")]);
    await youtube.addTracks(YOUTUBE_PLAYLIST, [youtubeById("summer-reruns", "topic")]);

    const outcome = await engine().runCycle("sync1");
    expect(outcome.counters).toMatchObject({ addedToA: 0, addedToB: 0, linked: 1 });
  });

  it("recovers from a failure between the platform write and the ledger update without duplicating", async () => {
    await engine().runCycle("sync1");
    await spotify.addTracks(SPOTIFY_PLAYLIST, [spotifyById("velvet-hours")]);

    store.failNextEntryUpdate = true; // the video gets added, but recording it fails
    const failed = await engine().runCycle("sync1");
    expect(failed.counters.errors).toBe(1);
    const officialId = sandboxYouTubeId("velvet-hours", "official");
    expect((await ids(youtube, YOUTUBE_PLAYLIST)).filter((id) => id === officialId)).toHaveLength(1);

    const recovered = await engine().runCycle("sync1");
    expect(recovered.counters.addedToB).toBe(0);
    expect(recovered.counters.linked).toBe(1);
    expect((await ids(youtube, YOUTUBE_PLAYLIST)).filter((id) => id === officialId)).toHaveLength(1);
  });

  it("confirms PENDING operations left by a crashed run instead of repeating them", async () => {
    await engine().runCycle("sync1");
    await spotify.addTracks(SPOTIFY_PLAYLIST, [spotifyById("glass-horizon")]);
    const sizeB = (await ids(youtube, YOUTUBE_PLAYLIST)).length;

    // Simulate a process crash right after the platform write: the operation stays PENDING.
    const originalComplete = store.completeOperation.bind(store);
    const originalUpdate = store.updateEntry.bind(store);
    let crashed = false;
    store.updateEntry = async (id, patch) => {
      if (!crashed && patch.presentB === true) {
        crashed = true;
        throw Object.assign(new Error("process killed"), { fatal: true });
      }
      return originalUpdate(id, patch);
    };
    store.completeOperation = async (id, result) => {
      if (crashed && result.status === "FAILED") return; // a killed process never records the failure
      return originalComplete(id, result);
    };
    await engine().runCycle("sync1");
    store.updateEntry = originalUpdate;
    store.completeOperation = originalComplete;

    expect([...store.operations.values()].some((o) => o.status === "PENDING")).toBe(true);
    expect(await ids(youtube, YOUTUBE_PLAYLIST)).toHaveLength(sizeB + 1);

    const outcome = await engine().runCycle("sync1");
    expect(outcome.counters.addedToB).toBe(0);
    expect([...store.operations.values()].some((o) => o.status === "PENDING")).toBe(false);
    expect(await ids(youtube, YOUTUBE_PLAYLIST)).toHaveLength(sizeB + 1);
  });

  it("honours one-way sync", async () => {
    const outcome = await engine({ direction: "A_TO_B" }).runCycle("sync1");
    expect(outcome.counters.addedToA).toBe(0);
    expect(outcome.counters.addedToB).toBe(4);
    expect(await ids(spotify, SPOTIFY_PLAYLIST)).toHaveLength(6);
  });

  it("does not retry unmatched tracks on every cycle", async () => {
    await engine().runCycle("sync1");
    current = new Date(current.getTime() + 60 * 60_000);
    const soon = await engine().runCycle("sync1");
    expect(soon.counters.unmatched).toBe(0);

    current = new Date(current.getTime() + 7 * 60 * 60_000);
    const later = await engine().runCycle("sync1");
    expect(later.counters.unmatched).toBe(2);
  });

  it("pauses until the quota resets and marks the run as failed", async () => {
    const resetAt = new Date("2026-09-15T07:00:00Z");
    youtube.getPlaylistTracks = async () => {
      throw new QuotaExceededError({ platform: "YOUTUBE", bucket: "default", resetAt });
    };
    const outcome = await engine().runCycle("sync1");
    expect(outcome.status).toBe("FAILED");
    expect(outcome.nextRunAt).toEqual(resetAt);
    expect(store.syncs.get("sync1")!.status).toBe("ACTIVE");
  });

  it("skips paused syncs", async () => {
    const outcome = await engine({ status: "PAUSED" }).runCycle("sync1");
    expect(outcome.status).toBe("SKIPPED");
    expect(store.runs.size).toBe(0);
  });
});
