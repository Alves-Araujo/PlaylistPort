import { describe, expect, it } from "vitest";
import { buildSpotifySearchQuery, parseSpotifyTrackUrl } from "@/server/platforms/spotify/spotify-mappers";
import { parseIsoDuration, parseYouTubeVideoTitle } from "@/server/platforms/youtube/title-parser";
import { parseYouTubeVideoUrl } from "@/server/platforms/youtube/youtube-mappers";

describe("parseYouTubeVideoTitle", () => {
  it("uses the channel for auto-generated Topic channels", () => {
    expect(parseYouTubeVideoTitle("Midnight Drive", "Neon Rivers - Topic")).toEqual({
      title: "Midnight Drive",
      artists: ["Neon Rivers"],
      isOfficialArtistChannel: true,
    });
  });

  it("splits 'Artist - Title' uploads", () => {
    const parsed = parseYouTubeVideoTitle("Low Tide Society & Mira Solen - Silver Lining (Official Video)", "LowTideSocietyVEVO");
    expect(parsed.artists).toEqual(["Low Tide Society", "Mira Solen"]);
    expect(parsed.title).toBe("Silver Lining (Official Video)");
    expect(parsed.isOfficialArtistChannel).toBe(true);
  });

  it('handles Artist "Title" uploads', () => {
    expect(parseYouTubeVideoTitle('Aurora Vale "Paper Satellites"', "Aurora Vale").title).toBe("Paper Satellites");
  });

  it("falls back to the channel name", () => {
    expect(parseYouTubeVideoTitle("Weightless", "Mira Solen Official")).toMatchObject({ title: "Weightless", artists: ["Mira Solen"] });
  });
});

describe("parseIsoDuration", () => {
  it("parses ISO-8601 durations", () => {
    expect(parseIsoDuration("PT3M20S")).toBe(200_000);
    expect(parseIsoDuration("PT1H2M3S")).toBe(3_723_000);
    expect(parseIsoDuration("P0D")).toBe(0);
    expect(parseIsoDuration("3:20")).toBeNull();
  });
});

describe("track URL parsing", () => {
  it("extracts YouTube video ids", () => {
    expect(parseYouTubeVideoUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3")).toBe("dQw4w9WgXcQ");
    expect(parseYouTubeVideoUrl("https://music.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(parseYouTubeVideoUrl("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(parseYouTubeVideoUrl("https://example.com/watch?v=dQw4w9WgXcQ")).toBeNull();
  });

  it("extracts Spotify track ids", () => {
    expect(parseSpotifyTrackUrl("https://open.spotify.com/intl-pt/track/4iV5W9uYEdYUVa79Axb7Rh?si=abc")).toBe("4iV5W9uYEdYUVa79Axb7Rh");
    expect(parseSpotifyTrackUrl("spotify:track:4iV5W9uYEdYUVa79Axb7Rh")).toBe("4iV5W9uYEdYUVa79Axb7Rh");
    expect(parseSpotifyTrackUrl("https://open.spotify.com/album/4iV5W9uYEdYUVa79Axb7Rh")).toBeNull();
  });

  it("builds Spotify field-filter queries", () => {
    expect(buildSpotifySearchQuery({ title: 'Song "Name"', artists: ["Artist: One"] })).toBe('track:"Song Name" artist:"Artist One"');
    expect(buildSpotifySearchQuery({ title: "x", artists: [], isrc: "us-abc-12" })).toBe("isrc:usabc12");
  });
});
