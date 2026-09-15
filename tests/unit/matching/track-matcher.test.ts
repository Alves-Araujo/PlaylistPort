import { describe, expect, it, vi } from "vitest";
import type { NormalizedTrack } from "@/domain/music";
import { AiDisambiguator } from "@/server/ai/disambiguator";
import type { AIProvider } from "@/server/ai/provider";
import { TrackMatcher, type MappingCache } from "@/server/matching/track-matcher";
import { SPOTIFY_CAPABILITIES } from "@/server/platforms/spotify/spotify-adapter";
import type { PlatformCapabilities, TrackSearchQuery } from "@/server/platforms/types";
import { YOUTUBE_CAPABILITIES } from "@/server/platforms/youtube/youtube-adapter";
import { spotifyTrack, youtubeTrack } from "../../helpers/fixtures";

function target(
  platform: "SPOTIFY" | "YOUTUBE",
  respond: (query: TrackSearchQuery) => NormalizedTrack[],
  capabilities: PlatformCapabilities = platform === "SPOTIFY" ? SPOTIFY_CAPABILITIES : YOUTUBE_CAPABILITIES,
) {
  const calls: TrackSearchQuery[] = [];
  return {
    calls,
    source: {
      platform,
      capabilities,
      searchTracks: async (query: TrackSearchQuery) => {
        calls.push(query);
        return respond(query);
      },
    },
  };
}

describe("TrackMatcher", () => {
  it("uses ISRC search first when the target supports it", async () => {
    const t = target("SPOTIFY", (q) => (q.isrc ? [spotifyTrack({ externalId: "isrc_hit" })] : []));
    const result = await new TrackMatcher().match(spotifyTrack(), t.source, { userId: "u1" });
    expect(result.status).toBe("MATCHED");
    expect(result.method).toBe("ISRC");
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0]!.isrc).toBe("TB1234567890");
  });

  it("issues a single metadata search for quota-bound targets", async () => {
    const t = target("YOUTUBE", () => [youtubeTrack()]);
    const result = await new TrackMatcher().match(spotifyTrack(), t.source, { userId: "u1" });
    expect(result.status).toBe("MATCHED");
    expect(result.method).toBe("METADATA");
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0]!.isrc).toBeUndefined();
  });

  it("asks for review when only an uncertain candidate exists", async () => {
    const live = youtubeTrack({
      externalId: "live",
      title: "Midnight Drive (Live at Harbor Hall)",
      durationMs: 252_000,
      meta: { rawTitle: "Neon Rivers - Midnight Drive (Live at Harbor Hall)", channelTitle: "Neon Rivers" },
    });
    const result = await new TrackMatcher().match(spotifyTrack(), target("YOUTUBE", () => [live]).source, { userId: "u1" });
    expect(result.status).toBe("NEEDS_REVIEW");
    expect(result.candidates[0]!.track.externalId).toBe("live");
  });

  it("reports not found when nothing is returned", async () => {
    const result = await new TrackMatcher().match(spotifyTrack(), target("YOUTUBE", () => []).source, { userId: "u1" });
    expect(result.status).toBe("NOT_FOUND");
    expect(result.best).toBeNull();
  });

  it("refuses to guess between near-identical candidates", async () => {
    const a = youtubeTrack({ externalId: "a", durationMs: null });
    const b = youtubeTrack({ externalId: "b", durationMs: null });
    const result = await new TrackMatcher().match(spotifyTrack({ isrc: null }), target("YOUTUBE", () => [a, b]).source, { userId: "u1" });
    expect(result.status).toBe("NEEDS_REVIEW");
  });

  it("respects a stricter user auto-accept threshold", async () => {
    const official = youtubeTrack({ durationMs: null });
    const t = target("YOUTUBE", () => [official]);
    const result = await new TrackMatcher().match(spotifyTrack({ isrc: null }), t.source, { userId: "u1", thresholds: { autoAccept: 95 } });
    expect(result.status).toBe("NEEDS_REVIEW");
  });

  it("returns cached mappings without searching, and only caches reliable matches", async () => {
    const cache: MappingCache = {
      find: vi.fn(async () => ({ target: youtubeTrack({ externalId: "cached" }), score: 97, method: "METADATA" as const, confirmedByUser: false })),
      save: vi.fn(async () => {}),
    };
    const t = target("YOUTUBE", () => [youtubeTrack()]);
    const cached = await new TrackMatcher({ cache }).match(spotifyTrack(), t.source, { userId: "u1" });
    expect(cached.method).toBe("CACHE");
    expect(t.calls).toHaveLength(0);

    const saving: MappingCache = { find: vi.fn(async () => null), save: vi.fn(async () => {}) };
    await new TrackMatcher({ cache: saving }).match(spotifyTrack(), t.source, { userId: "u1" });
    expect(saving.save).toHaveBeenCalledTimes(1);

    const lowConfidence = youtubeTrack({ externalId: "probable", durationMs: null });
    await new TrackMatcher({ cache: saving }).match(spotifyTrack({ isrc: null }), target("YOUTUBE", () => [lowConfidence]).source, { userId: "u1" });
    expect(saving.save).toHaveBeenCalledTimes(1);
  });

  it("matches against tracks already in the destination without API calls", async () => {
    const t = target("YOUTUBE", () => []);
    const result = await new TrackMatcher().match(spotifyTrack(), t.source, { userId: "u1", localCandidates: [youtubeTrack()] });
    expect(result.status).toBe("MATCHED");
    expect(t.calls).toHaveLength(0);
  });

  describe("AI tie-break", () => {
    const provider = (choiceIndex: number | null): AIProvider & { rankTrackCandidates: ReturnType<typeof vi.fn> } => ({
      name: "fake",
      rankTrackCandidates: vi.fn(async () => ({ choiceIndex, confidence: 0.95 })),
    });

    it("is never consulted for Spotify data (policy)", async () => {
      const ai = provider(1);
      const a = youtubeTrack({ externalId: "a", durationMs: null });
      const b = youtubeTrack({ externalId: "b", durationMs: null });
      const result = await new TrackMatcher({ ai: new AiDisambiguator(ai) }).match(
        spotifyTrack({ isrc: null }),
        target("YOUTUBE", () => [a, b]).source,
        { userId: "u1", allowAi: true },
      );
      expect(ai.rankTrackCandidates).not.toHaveBeenCalled();
      expect(result.status).toBe("NEEDS_REVIEW");
    });

    it("breaks ties when every platform involved allows it and the user opted in", async () => {
      const ai = provider(1);
      const a = youtubeTrack({ externalId: "a", durationMs: null });
      const b = youtubeTrack({ externalId: "b", durationMs: null });
      const source = youtubeTrack({ externalId: "src", durationMs: null });
      const matcher = new TrackMatcher({ ai: new AiDisambiguator(ai) });

      const withoutOptIn = await matcher.match(source, target("YOUTUBE", () => [a, b]).source, { userId: "u1" });
      expect(ai.rankTrackCandidates).not.toHaveBeenCalled();
      expect(withoutOptIn.status).toBe("NEEDS_REVIEW");

      const result = await matcher.match(source, target("YOUTUBE", () => [a, b]).source, { userId: "u1", allowAi: true });
      expect(ai.rankTrackCandidates).toHaveBeenCalledTimes(1);
      const payload = ai.rankTrackCandidates.mock.calls[0]![0] as { source: Record<string, unknown> };
      expect(Object.keys(payload.source).sort()).toEqual(["album", "artists", "durationSeconds", "title"]);
      expect(result.method).toBe("AI");
      expect(result.best!.track.externalId).toBe("b");
    });
  });
});
