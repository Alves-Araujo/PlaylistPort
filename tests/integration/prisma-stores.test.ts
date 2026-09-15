import "dotenv/config";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { createPrismaClient } from "@/server/db";
import { PrismaMappingCache } from "@/server/matching/prisma-mapping-cache";
import { TrackMatcher } from "@/server/matching/track-matcher";
import { MigrationRunner } from "@/server/migration/migration-runner";
import { PrismaMigrationStore } from "@/server/migration/prisma-migration-store";
import { createInitialSandboxState } from "@/server/platforms/sandbox/catalog";
import { PrismaSandboxStore } from "@/server/platforms/sandbox/prisma-sandbox-store";
import { SandboxAdapter } from "@/server/platforms/sandbox/sandbox-adapter";
import { PrismaQuotaStore } from "@/server/quota/prisma-quota-store";
import { PrismaSyncStore } from "@/server/sync/prisma-sync-store";
import { SyncEngine } from "@/server/sync/sync-engine";
import { SANDBOX_SPOTIFY_TRACKS } from "@/server/platforms/sandbox/catalog";

const url = process.env.TEST_DATABASE_URL;

/**
 * Integration tests against a real PostgreSQL database.
 * Run `node scripts/prepare-test-db.mjs` first; skipped when TEST_DATABASE_URL is unset.
 */
describe.skipIf(!url)("Prisma-backed stores (PostgreSQL)", () => {
  let prisma: PrismaClient;

  beforeEach(async () => {
    prisma ??= createPrismaClient(url);
    await prisma.$executeRawUnsafe(
      'TRUNCATE "User", "Track", "ApiQuotaUsage" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  async function seedUserWithSandbox() {
    const user = await prisma.user.create({ data: { name: "Tester", isSandbox: true } });
    const make = (platform: "SPOTIFY" | "YOUTUBE") =>
      prisma.platformConnection.create({
        data: {
          userId: user.id,
          platform,
          externalAccountId: `${user.id}-${platform}`,
          platformUserId: `${user.id}-${platform}`,
          displayName: platform,
          isSandbox: true,
          sandboxState: createInitialSandboxState(platform) as unknown as Prisma.InputJsonValue,
        },
      });
    const [spotify, youtube] = await Promise.all([make("SPOTIFY"), make("YOUTUBE")]);
    const account = { externalAccountId: "a", platformUserId: "a", displayName: "a" };
    return {
      user,
      spotifyConnection: spotify,
      youtubeConnection: youtube,
      spotify: new SandboxAdapter("SPOTIFY", new PrismaSandboxStore(prisma, spotify.id), account),
      youtube: new SandboxAdapter("YOUTUBE", new PrismaSandboxStore(prisma, youtube.id), account),
    };
  }

  it("consumes quota atomically under concurrency", async () => {
    const store = new PrismaQuotaStore(prisma);
    const key = { platform: "YOUTUBE" as const, bucket: "search", day: "2026-09-14" };
    const results = await Promise.all(Array.from({ length: 40 }, () => store.tryConsume(key, 1, 25)));
    expect(results.filter(Boolean)).toHaveLength(25);
    expect(await store.getUsage(key)).toBe(25);
  });

  it("serializes concurrent sandbox playlist writes", async () => {
    const { spotify } = await seedUserWithSandbox();
    const playlist = await spotify.createPlaylist({ name: "Concurrent", visibility: "PRIVATE" });
    await Promise.all(SANDBOX_SPOTIFY_TRACKS.slice(0, 10).map((track) => spotify.addTracks(playlist.externalId, [track])));
    expect(await spotify.getPlaylistTracks(playlist.externalId)).toHaveLength(10);
  });

  it("enforces operation idempotency keys and reopens failed operations", async () => {
    const { user, spotifyConnection, youtubeConnection } = await seedUserWithSandbox();
    const sync = await prisma.playlistSync.create({
      data: {
        userId: user.id,
        name: "s",
        connectionAId: spotifyConnection.id,
        platformA: "SPOTIFY",
        playlistAId: "a",
        playlistAName: "a",
        connectionBId: youtubeConnection.id,
        platformB: "YOUTUBE",
        playlistBId: "b",
        playlistBName: "b",
        intervalMinutes: 60,
      },
    });
    const store = new PrismaSyncStore(prisma);
    const runId = await store.startRun(sync.id);
    const input = { syncId: sync.id, runId, idempotencyKey: "k1", type: "ADD" as const, side: "B" as const, syncItemId: "x", targetKey: "t" };

    const first = await store.beginOperation(input);
    expect(first).not.toBeNull();
    expect(await store.beginOperation(input)).toBeNull(); // PENDING
    await store.completeOperation(first!.id, { status: "FAILED", errorCode: "UNAVAILABLE" });
    expect(await store.beginOperation(input)).toMatchObject({ id: first!.id, status: "PENDING" });
    await store.completeOperation(first!.id, { status: "APPLIED" });
    expect(await store.beginOperation(input)).toBeNull(); // APPLIED
  });

  it("runs a full two-way sync cycle without loops", async () => {
    const { user, spotifyConnection, youtubeConnection, spotify, youtube } = await seedUserWithSandbox();
    const sync = await prisma.playlistSync.create({
      data: {
        userId: user.id,
        name: "Sunday Coffee",
        connectionAId: spotifyConnection.id,
        platformA: "SPOTIFY",
        playlistAId: "sbpl_sunday_coffee",
        playlistAName: "Sunday Coffee",
        connectionBId: youtubeConnection.id,
        platformB: "YOUTUBE",
        playlistBId: "sbpl_weekend_chill",
        playlistBName: "Weekend Chill",
        intervalMinutes: 60,
      },
    });
    const engine = new SyncEngine({ store: new PrismaSyncStore(prisma), adapters: { A: spotify, B: youtube }, matcher: new TrackMatcher() });

    const first = await engine.runCycle(sync.id);
    expect(first.status).toBe("COMPLETED");
    expect(first.counters.addedToA + first.counters.addedToB).toBeGreaterThan(0);

    const second = await engine.runCycle(sync.id);
    expect(second.counters).toMatchObject({ addedToA: 0, addedToB: 0, removedFromA: 0, removedFromB: 0 });
    expect(await prisma.syncEvent.count({ where: { syncId: sync.id, status: "PENDING" } })).toBe(0);
    expect(await prisma.syncHistory.count({ where: { syncId: sync.id } })).toBe(2);
  });

  it("migrates a playlist and reuses cached mappings on the next migration", async () => {
    const { user, spotifyConnection, youtubeConnection, spotify, youtube } = await seedUserWithSandbox();
    const cache = new PrismaMappingCache(prisma, 30);
    const searchSpy = vi.spyOn(youtube, "searchTracks");
    const runner = new MigrationRunner({
      store: new PrismaMigrationStore(prisma),
      matcher: new TrackMatcher({ cache }),
      getAdapter: async (id) => (id === spotifyConnection.id ? spotify : youtube),
      getMatchPreferences: async () => ({ thresholds: {}, allowAi: false }),
      sleep: async () => {},
    });
    const createJob = () =>
      prisma.migrationJob.create({
        data: {
          userId: user.id,
          sourceConnectionId: spotifyConnection.id,
          targetConnectionId: youtubeConnection.id,
          sourcePlatform: "SPOTIFY",
          targetPlatform: "YOUTUBE",
          sourcePlaylistId: "sbpl_morning_run",
          sourcePlaylistName: "Morning Run",
          targetMode: "NEW",
          targetPlaylistName: "Morning Run",
        },
      });

    const firstJob = await createJob();
    expect((await runner.run(firstJob.id)).status).toBe("COMPLETED");
    const firstSearches = searchSpy.mock.calls.length;
    const saved = await prisma.migrationJob.findUniqueOrThrow({ where: { id: firstJob.id } });
    expect(saved.totalTracks).toBe(12);
    expect(saved.processedTracks).toBe(12);
    expect(await prisma.trackMapping.count({ where: { scope: "global" } })).toBeGreaterThan(0);

    searchSpy.mockClear();
    const secondJob = await createJob();
    expect((await runner.run(secondJob.id)).status).toBe("COMPLETED");
    expect(searchSpy.mock.calls.length).toBeLessThan(firstSearches);
  });
});
