import { describe, expect, it } from "vitest";
import { confidenceForScore, rankCandidates, scoreCandidate } from "@/server/matching/scorer";
import { artistSimilarity, durationSimilarity, textSimilarity } from "@/server/matching/similarity";
import { parseYouTubeVideoTitle } from "@/server/platforms/youtube/title-parser";
import { spotifyTrack, youtubeTrack } from "../../helpers/fixtures";

function video(rawTitle: string, channelTitle: string, durationMs: number, externalId = "yt") {
  const parsed = parseYouTubeVideoTitle(rawTitle, channelTitle);
  return youtubeTrack({
    externalId,
    title: parsed.title,
    artists: parsed.artists,
    durationMs,
    meta: { rawTitle, channelTitle, isOfficialArtistChannel: parsed.isOfficialArtistChannel },
  });
}

describe("similarity primitives", () => {
  it("does not treat a prefix as identical", () => {
    expect(textSimilarity("Love", "Love Story")).toBeLessThan(0.8);
    expect(textSimilarity("Blinding Lights", "blinding lights!")).toBe(1);
  });

  it("finds artists mentioned only in a video title", () => {
    expect(artistSimilarity(["Neon Rivers"], ["Some Uploader"], "Neon Rivers - Midnight Drive")).toBeGreaterThanOrEqual(0.9);
  });

  it("grades duration differences", () => {
    expect(durationSimilarity(200_000, 201_000)).toBe(1);
    expect(durationSimilarity(200_000, 208_000)).toBe(0.7);
    expect(durationSimilarity(200_000, 300_000)).toBe(0);
    expect(durationSimilarity(null, 300_000)).toBeNull();
  });
});

describe("scoreCandidate", () => {
  it("scores identical metadata as a very reliable match", () => {
    const result = scoreCandidate(spotifyTrack(), youtubeTrack());
    expect(result.score).toBe(100);
    expect(result.confidence).toBe("HIGH");
  });

  it("treats equal ISRCs as the same recording", () => {
    const result = scoreCandidate(spotifyTrack(), spotifyTrack({ externalId: "other", title: "Midnight Drive - 2020 Mix" }));
    expect(result.breakdown.isrcMatch).toBe(true);
    expect(result.score).toBe(100);
  });

  it("accepts official music videos with a short intro", () => {
    const result = scoreCandidate(spotifyTrack(), video("Neon Rivers - Midnight Drive (Official Video)", "NeonRiversVEVO", 223_000));
    expect(result.score).toBeGreaterThanOrEqual(90);
  });

  it("penalizes a live version when the source is the studio recording", () => {
    const result = scoreCandidate(spotifyTrack(), video("Neon Rivers - Midnight Drive (Live at Harbor Hall)", "Neon Rivers", 252_000));
    expect(result.breakdown.versionDiff).toContain("+live");
    expect(result.score).toBeLessThan(75);
    expect(result.score).toBeGreaterThanOrEqual(50);
  });

  it("never auto-accepts the same title by a different artist", () => {
    const result = scoreCandidate(spotifyTrack({ isrc: null }), youtubeTrack({ artists: ["Sable Moon"], meta: undefined }));
    expect(result.score).toBeLessThanOrEqual(60);
  });

  it("caps different titles well below review threshold", () => {
    const result = scoreCandidate(
      spotifyTrack(),
      youtubeTrack({ title: "Glass Horizon", meta: { rawTitle: "Glass Horizon", channelTitle: "Neon Rivers - Topic" } }),
    );
    expect(result.score).toBeLessThanOrEqual(45);
  });

  it("does not call a match very reliable without duration evidence", () => {
    const result = scoreCandidate(spotifyTrack({ isrc: null }), youtubeTrack({ durationMs: null }));
    expect(result.score).toBe(89);
  });

  it("recovers lyric uploads formatted as 'Title - Artist'", () => {
    const source = spotifyTrack({ title: "Golden Static", artists: ["Nova Lumen"], durationMs: 201_000 });
    const result = scoreCandidate(source, video("Golden Static (Lyrics) - Nova Lumen", "Lyric Garden", 202_000));
    expect(result.confidence).toBe("PROBABLE");
  });

  it("ranks candidates and removes duplicates", () => {
    const ranked = rankCandidates(spotifyTrack(), [
      video("Neon Rivers - Midnight Drive (Live at Harbor Hall)", "Neon Rivers", 252_000, "live"),
      youtubeTrack({ externalId: "topic" }),
      youtubeTrack({ externalId: "topic" }),
    ]);
    expect(ranked.map((c) => c.track.externalId)).toEqual(["topic", "live"]);
  });
});

describe("confidenceForScore", () => {
  it("maps score bands", () => {
    expect(confidenceForScore(90)).toBe("HIGH");
    expect(confidenceForScore(89)).toBe("PROBABLE");
    expect(confidenceForScore(75)).toBe("PROBABLE");
    expect(confidenceForScore(74)).toBe("UNCERTAIN");
    expect(confidenceForScore(50)).toBe("UNCERTAIN");
    expect(confidenceForScore(49)).toBe("LOW");
  });
});
