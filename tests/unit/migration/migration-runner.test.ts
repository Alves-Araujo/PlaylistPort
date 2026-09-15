import { beforeEach, describe, expect, it } from "vitest";
import { PlatformError, QuotaExceededError } from "@/domain/errors";
import type { NormalizedTrack } from "@/domain/music";
import { TrackMatcher } from "@/server/matching/track-matcher";
import { InMemoryMigrationStore } from "@/server/migration/in-memory-migration-store";
import { MigrationRunner, chronologicalOrder, insertionIndex, type MigrationRunnerDeps } from "@/server/migration/migration-runner";
import type { MigrationItemRecord, MigrationJobRecord } from "@/server/migration/types";
import type { AddTracksOptions } from "@/server/platforms/types";
import { sandboxYouTubeId } from "@/server/platforms/sandbox/catalog";
import type { SandboxAdapter } from "@/server/platforms/sandbox/sandbox-adapter";
import { createSandboxPair, noSleep } from "../../helpers/fixtures";

function job(overrides: Partial<MigrationJobRecord> = {}): MigrationJobRecord {
  return {
    id: "job1",
    userId: "user1",
    sourceConnectionId: "spotify",
    targetConnectionId: "youtube",
    sourcePlatform: "SPOTIFY",
    targetPlatform: "YOUTUBE",
    sourcePlaylistId: "sbpl_late_night_drive",
    sourcePlaylistName: "Late Night Drive",
    targetMode: "NEW",
    targetPlaylistId: null,
    targetPlaylistName: "Late Night Drive",
    targetDescription: null,
    targetVisibility: "PRIVATE",
    reviewMode: "REVIEW",
    status: "QUEUED",
    runCount: 0,
    startedAt: null,
    ...overrides,
  };
}

describe("MigrationRunner", () => {
  let store: InMemoryMigrationStore;
  let spotify: SandboxAdapter;
  let youtube: SandboxAdapter;

  function runner(overrides: Partial<MigrationRunnerDeps> = {}) {
    const adapters: Record<string, SandboxAdapter> = { spotify, youtube };
    return new MigrationRunner({
      store,
      matcher: new TrackMatcher(),
      getAdapter: async (id) => adapters[id]!,
      getMatchPreferences: async () => ({ thresholds: {}, allowAi: false }),
      clock: { now: () => new Date("2026-09-14T12:00:00Z") },
      sleep: noSleep,
      ...overrides,
    });
  }

  async function targetTracks() {
    const record = store.jobs.get("job1")!;
    return youtube.getPlaylistTracks(record.targetPlaylistId!);
  }

  beforeEach(() => {
    ({ spotify, youtube } = createSandboxPair());
    store = new InMemoryMigrationStore();
    store.jobs.set("job1", job());
  });

  it("migrates a playlist, classifying every track", async () => {
    const outcome = await runner().run("job1");
    expect(outcome.status).toBe("COMPLETED");

    const record = store.jobs.get("job1")!;
    expect(record.totalTracks).toBe(16);
    expect(record.processedTracks).toBe(16);
    expect(record.notFound).toBeGreaterThanOrEqual(1); // tidal-memory has no upload
    expect(record.needsReview).toBeGreaterThanOrEqual(1); // hollow-moon only exists as a live video
    expect((record.addedTracks ?? 0) + (record.alternativeMatches ?? 0)).toBe((await targetTracks()).length);

    const statuses = store.itemsOf("job1").map((i) => i.status);
    expect(statuses).not.toContain("PENDING");
    expect(statuses).not.toContain("MATCHED");
    expect(store.notifications.at(-1)!.type).toBe("MIGRATION_NEEDS_REVIEW");
  });

  it("keeps going when individual tracks fail", async () => {
    const original = youtube.addTracks.bind(youtube);
    const badId = sandboxYouTubeId("glass-horizon", "official");
    youtube.addTracks = async (playlistId: string, tracks: NormalizedTrack[]) => {
      if (tracks.some((t) => t.externalId === badId)) {
        throw new PlatformError({ platform: "YOUTUBE", code: "BAD_REQUEST", message: "video unavailable" });
      }
      return original(playlistId, tracks);
    };

    const outcome = await runner().run("job1");
    expect(outcome.status).toBe("COMPLETED");
    const failed = store.itemsOf("job1").filter((i) => i.status === "FAILED");
    expect(failed).toHaveLength(1);
    expect(failed[0]!.sourceTrack.title).toBe("Glass Horizon");
    expect(store.jobs.get("job1")!.failed).toBe(1);
  });

  it("pauses on quota exhaustion and resumes without duplicating tracks", async () => {
    const original = youtube.addTracks.bind(youtube);
    let writes = 0;
    const resetAt = new Date("2026-09-15T07:00:00Z");
    youtube.addTracks = async (playlistId: string, tracks: NormalizedTrack[]) => {
      if (++writes > 4) throw new QuotaExceededError({ platform: "YOUTUBE", bucket: "default", resetAt });
      return original(playlistId, tracks);
    };

    const paused = await runner().run("job1");
    expect(paused).toEqual({ status: "WAITING_QUOTA", resumeAt: resetAt });
    expect(store.jobs.get("job1")!.status).toBe("WAITING_QUOTA");
    expect(await targetTracks()).toHaveLength(4);
    expect(store.notifications.map((n) => n.type)).toContain("MIGRATION_PAUSED");

    youtube.addTracks = original;
    const resumed = await runner().run("job1");
    expect(resumed.status).toBe("COMPLETED");
    const ids = (await targetTracks()).map((t) => t.track.externalId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(youtube.getPlaylists).toBeDefined();
    expect((await youtube.getPlaylists()).filter((p) => p.name === "Late Night Drive")).toHaveLength(1);
  });

  it("does not duplicate a track that was added right before a crash", async () => {
    store.failNextUpdateTo = "ADDED";
    const crashed = await runner().run("job1");
    expect(crashed.status).toBe("RETRY");

    const resumed = await runner().run("job1");
    expect(resumed.status).toBe("COMPLETED");
    const ids = (await targetTracks()).map((t) => t.track.externalId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(store.itemsOf("job1").filter((i) => i.status === "ALREADY_PRESENT")).toHaveLength(1);
  });

  it("adds reviewed tracks on the next run", async () => {
    await runner().run("job1");
    const review = store.itemsOf("job1").find((i) => i.status === "NEEDS_REVIEW")!;
    const choice = review.candidates![0]!.track;
    await store.updateItem(review.id, { status: "MATCHED", targetTrack: choice, matchMethod: "USER", matchScore: review.candidates![0]!.score });

    const before = (await targetTracks()).length;
    const outcome = await runner().run("job1");
    expect(outcome.status).toBe("COMPLETED");
    expect(await targetTracks()).toHaveLength(before + 1);
    expect(store.itemsOf("job1").find((i) => i.id === review.id)!.status).toBe("ADDED");
  });

  it("skips tracks already present in an existing destination playlist", async () => {
    store.jobs.set(
      "job1",
      job({
        sourcePlaylistId: "sbpl_sunday_coffee",
        targetMode: "EXISTING",
        targetPlaylistId: "sbpl_weekend_chill",
        targetPlaylistName: "Weekend Chill",
      }),
    );
    const outcome = await runner().run("job1");
    expect(outcome.status).toBe("COMPLETED");
    expect(store.jobs.get("job1")!.alreadyPresent).toBe(2);
    const ids = (await youtube.getPlaylistTracks("sbpl_weekend_chill")).map((t) => t.track.externalId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("fails permanently when the source playlist is not readable", async () => {
    spotify.getPlaylistTracks = async () => {
      throw new PlatformError({ platform: "SPOTIFY", code: "FORBIDDEN", message: "403" });
    };
    const outcome = await runner().run("job1");
    expect(outcome.status).toBe("FAILED");
    expect(store.jobs.get("job1")!.status).toBe("FAILED");
    expect(store.notifications.at(-1)!.type).toBe("MIGRATION_FAILED");
  });

  it("stops when the job is cancelled", async () => {
    store.jobs.get("job1")!.status = "CANCELLED";
    expect((await runner().run("job1")).status).toBe("CANCELLED");
  });

  it("adds tracks oldest-first, spaced apart and at their source positions (newest-first source playlist)", async () => {
    store.jobs.set(
      "job1",
      job({
        sourceConnectionId: "youtube",
        targetConnectionId: "spotify",
        sourcePlatform: "YOUTUBE",
        targetPlatform: "SPOTIFY",
        sourcePlaylistId: "sbpl_road_trip",
        sourcePlaylistName: "Road Trip Mix",
        targetPlaylistName: "Road Trip Mix",
      }),
    );
    // Like the user's YouTube Music playlist: the song at the top is the most recently added.
    const readSource = youtube.getPlaylistTracks.bind(youtube);
    youtube.getPlaylistTracks = async (id: string) =>
      (await readSource(id)).map((entry) => ({ ...entry, addedAt: new Date(Date.UTC(2026, 0, 30 - entry.position)).toISOString() }));

    const addOrder: string[] = [];
    const addToSpotify = spotify.addTracks.bind(spotify);
    spotify.addTracks = async (playlistId: string, tracks: NormalizedTrack[], options?: AddTracksOptions) => {
      addOrder.push(...tracks.map((t) => t.externalId));
      return addToSpotify(playlistId, tracks, options);
    };
    const sleeps: number[] = [];

    const outcome = await runner({ sleep: async (ms) => void sleeps.push(ms) }).run("job1");
    expect(outcome.status).toBe("COMPLETED");

    const items = store.itemsOf("job1");
    expect(items.map((i) => i.status)).toEqual(["ADDED", "ADDED", "ADDED", "ADDED"]);
    const bySourcePosition = items.map((i) => i.targetTrack!.externalId);

    expect(addOrder).toEqual([...bySourcePosition].reverse());
    const finalOrder = (await spotify.getPlaylistTracks(store.jobs.get("job1")!.targetPlaylistId!)).map((e) => e.track.externalId);
    expect(finalOrder).toEqual(bySourcePosition);
    expect(sleeps).toHaveLength(bySourcePosition.length - 1);
    expect(Math.min(...sleeps)).toBeGreaterThanOrEqual(1000);
  });

  it("auto-accepts the best candidate for uncertain matches when asked, but never for tracks without one", async () => {
    store.jobs.set("job1", job({ reviewMode: "AUTO_ACCEPT" }));
    const outcome = await runner().run("job1");
    expect(outcome.status).toBe("COMPLETED");

    const record = store.jobs.get("job1")!;
    expect(record.needsReview).toBe(0);
    expect(record.notFound).toBeGreaterThanOrEqual(1); // tidal-memory has no plausible candidate

    const items = store.itemsOf("job1");
    const hollowMoon = items.find((i) => i.sourceTrack.title === "Hollow Moon")!;
    expect(hollowMoon.status).toBe("ADDED");
    expect(hollowMoon.matchScore!).toBeLessThan(75);

    const addedInSourceOrder = items.filter((i) => i.status === "ADDED").map((i) => i.targetTrack!.externalId);
    expect((await targetTracks()).map((t) => t.track.externalId)).toEqual(addedInSourceOrder);
  });
});

describe("migration ordering helpers", () => {
  const item = (position: number, addedAt: string | null) =>
    ({ id: `i${position}`, position, sourceAddedAt: addedAt ? new Date(addedAt) : null }) as MigrationItemRecord;

  it("orders by date added and breaks same-second ties following the playlist's direction", () => {
    const newestFirst = [
      item(0, "2026-03-01T00:00:01Z"),
      item(1, "2026-03-01T00:00:01Z"),
      item(2, "2026-02-01T00:00:00Z"),
      item(3, "2026-01-01T00:00:00Z"),
    ];
    expect(chronologicalOrder(newestFirst).map((i) => i.position)).toEqual([3, 2, 1, 0]);

    const oldestFirst = [item(0, "2026-01-01T00:00:00Z"), item(1, "2026-02-01T00:00:00Z"), item(2, "2026-02-01T00:00:00Z")];
    expect(chronologicalOrder(oldestFirst).map((i) => i.position)).toEqual([0, 1, 2]);

    expect(chronologicalOrder([item(1, null), item(0, null)]).map((i) => i.position)).toEqual([0, 1]);
  });

  it("computes insertion indexes relative to the tracks already added", () => {
    expect(insertionIndex([], 5, 0, 0)).toBe(0);
    expect(insertionIndex([0, 7], 5, 2, 4)).toBe(3);
    expect(insertionIndex([0, 1, 2], 9, 10, 4)).toBe(4);
  });
});
