import { describe, expect, it } from "vitest";
import {
  cleanArtistName,
  detectVersionTags,
  normalizeText,
  parseTrackTitle,
  splitArtistNames,
} from "@/server/matching/normalize";

describe("normalizeText", () => {
  it("removes accents, punctuation and case", () => {
    expect(normalizeText("  Beyoncé — Déjà Vu!! ")).toBe("beyonce deja vu");
  });

  it("expands ampersands and drops apostrophes", () => {
    expect(normalizeText("Guns N' Roses & Friends")).toBe("guns n roses and friends");
  });

  it("keeps non-Latin scripts intact", () => {
    expect(normalizeText("残酷な天使のテーゼ")).toBe("残酷な天使のテーゼ");
  });
});

describe("parseTrackTitle", () => {
  it("extracts featuring credits and version tags from brackets", () => {
    const parsed = parseTrackTitle("Song Name (feat. Artist B & Artist C) [Live]");
    expect(parsed.base).toBe("Song Name");
    expect(parsed.featured).toEqual(["Artist B", "Artist C"]);
    expect([...parsed.tags]).toEqual(["live"]);
  });

  it("reads Spotify-style dash suffixes", () => {
    const parsed = parseTrackTitle("Paper Satellites - Remastered 2011");
    expect(parsed.base).toBe("Paper Satellites");
    expect(parsed.tags.has("remaster")).toBe(true);
  });

  it("does not tag song names that merely contain version words", () => {
    const parsed = parseTrackTitle("Live Forever");
    expect(parsed.base).toBe("Live Forever");
    expect(parsed.tags.size).toBe(0);
  });

  it("removes video noise but keeps meaningful bracket content", () => {
    expect(parseTrackTitle("Midnight Drive (Official Music Video)").base).toBe("Midnight Drive");
    expect(parseTrackTitle("Symphony (Part 2)").base).toBe("Symphony Part 2");
  });

  it("detects 'live at' phrases and inline featuring", () => {
    expect(parseTrackTitle("Hollow Moon - Live at Harbor Hall").tags.has("live")).toBe(true);
    expect(parseTrackTitle("Silver Lining ft. Mira Solen").featured).toEqual(["Mira Solen"]);
  });

  it("keeps dash segments that carry no version information", () => {
    expect(parseTrackTitle("Chapter One - The Return").base).toBe("Chapter One - The Return");
  });
});

describe("artist helpers", () => {
  it("splits common artist separators", () => {
    expect(splitArtistNames("Artist A, Artist B & Artist C feat. Artist D")).toEqual(["Artist A", "Artist B", "Artist C", "Artist D"]);
  });

  it("cleans platform decorations", () => {
    expect(cleanArtistName("Neon Rivers - Topic")).toBe("Neon Rivers");
    expect(cleanArtistName("NeonRiversVEVO")).toBe("NeonRivers");
  });

  it("detects remix-like variants", () => {
    expect([...detectVersionTags("Nightcore sped up remix")].sort()).toEqual(["nightcore", "remix", "sped_up"]);
  });
});
