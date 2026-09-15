import type { NormalizedTrack, PlatformAccount } from "@/domain/music";
import { createInitialSandboxState } from "@/server/platforms/sandbox/catalog";
import { InMemorySandboxStore, SandboxAdapter } from "@/server/platforms/sandbox/sandbox-adapter";

export function spotifyTrack(overrides: Partial<NormalizedTrack> = {}): NormalizedTrack {
  return {
    platform: "SPOTIFY",
    externalId: "sp_midnight",
    uri: "spotify:track:sp_midnight",
    title: "Midnight Drive",
    artists: ["Neon Rivers"],
    album: "City Lights",
    durationMs: 214_000,
    isrc: "TB1234567890",
    ...overrides,
  };
}

export function youtubeTrack(overrides: Partial<NormalizedTrack> = {}): NormalizedTrack {
  return {
    platform: "YOUTUBE",
    externalId: "yt_midnight",
    title: "Midnight Drive",
    artists: ["Neon Rivers"],
    album: null,
    durationMs: 214_000,
    isrc: null,
    meta: { rawTitle: "Midnight Drive", channelTitle: "Neon Rivers - Topic", isOfficialArtistChannel: true },
    ...overrides,
  };
}

const account = (name: string): PlatformAccount => ({
  externalAccountId: `acct_${name}`,
  platformUserId: `user_${name}`,
  displayName: name,
});

export function createSandboxPair() {
  const spotifyStore = new InMemorySandboxStore(createInitialSandboxState("SPOTIFY"));
  const youtubeStore = new InMemorySandboxStore(createInitialSandboxState("YOUTUBE"));
  return {
    spotify: new SandboxAdapter("SPOTIFY", spotifyStore, account("spotify")),
    youtube: new SandboxAdapter("YOUTUBE", youtubeStore, account("youtube")),
  };
}

/** Minimal fetch double: routes by predicate, records calls. */
export function createFetchMock(
  handler: (url: URL, init: RequestInit) => { status?: number; body?: unknown; headers?: Record<string, string> },
) {
  const calls: Array<{ url: URL; init: RequestInit }> = [];
  const fetchImpl = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    calls.push({ url, init });
    const { status = 200, body, headers = {} } = handler(url, init);
    return new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", ...headers },
    });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

export const noSleep = async () => {};
