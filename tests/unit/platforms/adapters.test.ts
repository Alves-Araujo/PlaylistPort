import { describe, expect, it, vi } from "vitest";
import { QuotaExceededError } from "@/domain/errors";
import { InMemoryQuotaStore, QuotaLedger } from "@/server/quota/quota-ledger";
import { SpotifyAdapter } from "@/server/platforms/spotify/spotify-adapter";
import { YouTubeAdapter } from "@/server/platforms/youtube/youtube-adapter";
import { createFetchMock, noSleep } from "../../helpers/fixtures";

function tokens() {
  return {
    getAccessToken: vi.fn(async () => "old-token"),
    refreshAccessToken: vi.fn(async () => "new-token"),
  };
}

const spotifyTrackPayload = (id: string, extra: Record<string, unknown> = {}) => ({
  type: "track",
  id,
  uri: `spotify:track:${id}`,
  name: `Song ${id}`,
  artists: [{ name: "Artist" }],
  album: { name: "Album", images: [] },
  duration_ms: 200_000,
  external_ids: { isrc: "usabc1234567" },
  ...extra,
});

describe("SpotifyAdapter", () => {
  it("paginates playlists and flags playlists it cannot read", async () => {
    const { fetchImpl } = createFetchMock((url) => {
      if (url.pathname === "/v1/me") return { body: { id: "me", account_id: "acc", display_name: "Me" } };
      if (url.pathname === "/v1/me/playlists" && !url.searchParams.has("offset")) {
        return {
          body: {
            items: [{ id: "p1", name: "Mine", owner: { id: "me" }, public: true, items: { total: 3 }, snapshot_id: "s1" }],
            next: "https://api.spotify.com/v1/me/playlists?offset=50&limit=50",
          },
        };
      }
      return { body: { items: [{ id: "p2", name: "Followed", owner: { id: "someone" }, public: true, tracks: { total: 9 } }], next: null } };
    });
    const adapter = new SpotifyAdapter(tokens(), { fetchImpl, sleep: noSleep });
    const playlists = await adapter.getPlaylists();
    expect(playlists.map((p) => [p.name, p.trackCount, p.canReadItems])).toEqual([
      ["Mine", 3, true],
      ["Followed", 9, false],
    ]);
  });

  it("reads playlist items (new and legacy field names) and skips local files and episodes", async () => {
    const { fetchImpl, calls } = createFetchMock(() => ({
      body: {
        items: [
          { item: spotifyTrackPayload("a") },
          { track: spotifyTrackPayload("b") },
          { is_local: true, item: spotifyTrackPayload("local", { id: null }) },
          { item: { type: "episode", id: "ep", uri: "spotify:episode:ep", name: "Pod", artists: [] } },
          { item: null },
        ],
        next: null,
      },
    }));
    const adapter = new SpotifyAdapter(tokens(), { fetchImpl, sleep: noSleep });
    const entries = await adapter.getPlaylistTracks("p1");
    expect(calls[0]!.url.pathname).toBe("/v1/playlists/p1/items");
    expect(entries.map((e) => [e.track.externalId, e.position, e.track.isrc])).toEqual([
      ["a", 0, "USABC1234567"],
      ["b", 1, "USABC1234567"],
    ]);
  });

  it("refreshes the access token once after a 401", async () => {
    const auth = tokens();
    const { fetchImpl, calls } = createFetchMock((_url, init) => {
      const header = (init.headers as Record<string, string>).Authorization;
      return header === "Bearer old-token"
        ? { status: 401, body: { error: { status: 401, message: "The access token expired" } } }
        : { body: { id: "me", display_name: "Me" } };
    });
    const adapter = new SpotifyAdapter(auth, { fetchImpl, sleep: noSleep });
    await expect(adapter.getUser()).resolves.toMatchObject({ displayName: "Me" });
    expect(auth.refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(2);
  });

  it("requires reconnecting when a refreshed token is still rejected", async () => {
    const { fetchImpl } = createFetchMock(() => ({ status: 401, body: { error: { status: 401, message: "revoked" } } }));
    const adapter = new SpotifyAdapter(tokens(), { fetchImpl, sleep: noSleep });
    await expect(adapter.getUser()).rejects.toMatchObject({ code: "REAUTH_REQUIRED" });
  });

  it("caps search limit at 10 and removes tracks by URI in batches", async () => {
    const { fetchImpl, calls } = createFetchMock((url) =>
      url.pathname === "/v1/search" ? { body: { tracks: { items: [spotifyTrackPayload("x")], next: null } } } : { body: { snapshot_id: "s" } },
    );
    const adapter = new SpotifyAdapter(tokens(), { fetchImpl, sleep: noSleep });
    await adapter.searchTracks({ title: "Song", artists: ["Artist"] }, { limit: 50 });
    expect(calls[0]!.url.searchParams.get("limit")).toBe("10");

    await adapter.removeTracks("p1", [{ itemRef: "spotify:track:a" }, { itemRef: "spotify:track:a" }, { itemRef: "spotify:track:b" }]);
    const removal = calls.find((c) => c.init.method === "DELETE")!;
    expect(removal.url.pathname).toBe("/v1/playlists/p1/items");
    expect(JSON.parse(removal.init.body as string)).toEqual({ items: [{ uri: "spotify:track:a" }, { uri: "spotify:track:b" }] });
  });

  it("inserts tracks at a given position", async () => {
    const { fetchImpl, calls } = createFetchMock(() => ({ status: 201, body: { snapshot_id: "s" } }));
    const adapter = new SpotifyAdapter(tokens(), { fetchImpl, sleep: noSleep });
    const result = await adapter.addTracks("p1", [{ platform: "SPOTIFY", externalId: "a", title: "a", artists: [] }], { position: 3 });
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ uris: ["spotify:track:a"], position: 3 });
    expect(result.entries[0]!.position).toBe(3);
  });
});

describe("YouTubeAdapter", () => {
  const clock = { now: () => new Date("2026-09-14T12:00:00Z") };
  const ledger = (store = new InMemoryQuotaStore()) =>
    new QuotaLedger(store, "YOUTUBE", { default: { limit: 10_000, reserve: 0 }, search: { limit: 100, reserve: 0 } }, clock);

  it("charges search to the search bucket and durations to the default bucket", async () => {
    const quota = ledger();
    const { fetchImpl, calls } = createFetchMock((url) => {
      if (url.pathname.endsWith("/search")) return { body: { items: [{ id: { kind: "youtube#video", videoId: "vid00000001" } }] } };
      return {
        body: {
          items: [{ id: "vid00000001", snippet: { title: "Song", channelTitle: "Artist - Topic" }, contentDetails: { duration: "PT3M20S" } }],
        },
      };
    });
    const adapter = new YouTubeAdapter(tokens(), { fetchImpl, sleep: noSleep, quota, priority: "background" });
    const results = await adapter.searchTracks({ title: "Song", artists: ["Artist"] });

    expect(results[0]).toMatchObject({ title: "Song", artists: ["Artist"], durationMs: 200_000 });
    expect(calls[0]!.url.searchParams.get("videoCategoryId")).toBe("10");
    expect(await quota.usage()).toMatchObject([
      { bucket: "default", used: 1 },
      { bucket: "search", used: 1 },
    ]);
  });

  it("converts a quotaExceeded response into a pause until the Pacific reset", async () => {
    const quota = ledger();
    const { fetchImpl } = createFetchMock(() => ({
      status: 403,
      body: { error: { code: 403, message: "quota", errors: [{ reason: "quotaExceeded" }] } },
    }));
    const adapter = new YouTubeAdapter(tokens(), { fetchImpl, sleep: noSleep, quota, priority: "background" });
    const error = await adapter.addTracks("pl", [{ platform: "YOUTUBE", externalId: "vid00000001", title: "x", artists: [] }]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(QuotaExceededError);
    expect((error as QuotaExceededError).resetAt.toISOString()).toBe("2026-09-15T07:00:00.000Z");
    expect((await quota.usage())[0]!.used).toBe(10_000);
  });

  it("does not call the API when the local ledger is exhausted", async () => {
    const store = new InMemoryQuotaStore();
    const quota = ledger(store);
    await quota.markExhausted("default");
    const { fetchImpl, calls } = createFetchMock(() => ({ body: {} }));
    const adapter = new YouTubeAdapter(tokens(), { fetchImpl, sleep: noSleep, quota, priority: "background" });
    await expect(adapter.getPlaylists()).rejects.toBeInstanceOf(QuotaExceededError);
    expect(calls).toHaveLength(0);
  });

  it("inserts one playlist item per track and treats missing items as already removed", async () => {
    const quota = ledger();
    let n = 0;
    const { fetchImpl, calls } = createFetchMock((_url, init) => {
      if (init.method === "DELETE") return { status: 404, body: { error: { code: 404, errors: [{ reason: "playlistItemNotFound" }] } } };
      return { body: { id: `item${++n}`, snippet: { position: n - 1 } } };
    });
    const adapter = new YouTubeAdapter(tokens(), { fetchImpl, sleep: noSleep, quota, priority: "interactive" });
    const result = await adapter.addTracks("pl", [
      { platform: "YOUTUBE", externalId: "vid00000001", title: "a", artists: [] },
      { platform: "YOUTUBE", externalId: "vid00000002", title: "b", artists: [] },
    ]);
    expect(result.entries.map((e) => e.itemRef)).toEqual(["item1", "item2"]);
    await expect(adapter.removeTracks("pl", [{ itemRef: "gone" }])).resolves.toBeUndefined();
    expect(calls).toHaveLength(3);
    expect((await quota.usage())[0]!.used).toBe(150);
  });

  it("falls back to appending when the playlist rejects explicit positions", async () => {
    const quota = ledger();
    const bodies: Array<{ snippet: { position?: number } }> = [];
    const { fetchImpl } = createFetchMock((_url, init) => {
      const body = JSON.parse(init.body as string) as { snippet: { position?: number } };
      bodies.push(body);
      if (body.snippet.position !== undefined) {
        return { status: 400, body: { error: { code: 400, errors: [{ reason: "manualSortRequired" }] } } };
      }
      return { body: { id: `item${bodies.length}`, snippet: { position: 7 } } };
    });
    const adapter = new YouTubeAdapter(tokens(), { fetchImpl, sleep: noSleep, quota, priority: "background" });
    const result = await adapter.addTracks("pl", [{ platform: "YOUTUBE", externalId: "vid00000001", title: "a", artists: [] }], { position: 2 });
    expect(bodies.map((b) => b.snippet.position)).toEqual([2, undefined]);
    expect(result.entries[0]).toMatchObject({ itemRef: "item2", position: 7 });
  });
});
