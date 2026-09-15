import { describe, expect, it, vi } from "vitest";
import { PlatformError } from "@/domain/errors";
import { HttpClient, computeBackoffDelay, parseRetryAfter, DEFAULT_RETRY_POLICY } from "@/lib/http";
import { classifySpotifyError } from "@/server/platforms/spotify/spotify-mappers";
import { createFetchMock } from "../../helpers/fixtures";

function client(fetchImpl: typeof fetch, sleep = vi.fn(async () => {})) {
  return { sleep, http: new HttpClient({ platform: "SPOTIFY", classifyError: classifySpotifyError, fetchImpl, sleep, random: () => 1 }) };
}

describe("HttpClient", () => {
  it("waits for Retry-After on 429 and then succeeds", async () => {
    let calls = 0;
    const { fetchImpl } = createFetchMock(() => (++calls === 1 ? { status: 429, headers: { "retry-after": "2" } } : { body: { ok: true } }));
    const { http, sleep } = client(fetchImpl);
    const response = await http.request<{ ok: boolean }>({ url: "https://api.spotify.com/v1/me" });
    expect(response.data.ok).toBe(true);
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it("retries server errors with exponential backoff and gives up after max attempts", async () => {
    const { fetchImpl, calls } = createFetchMock(() => ({ status: 503, body: { error: { status: 503, message: "down" } } }));
    const { http, sleep } = client(fetchImpl);
    await expect(http.request({ url: "https://api.spotify.com/v1/me" })).rejects.toMatchObject({ code: "UNAVAILABLE" });
    expect(calls).toHaveLength(DEFAULT_RETRY_POLICY.maxAttempts);
    expect(sleep.mock.calls.map((c) => (c as unknown[])[0])).toEqual([500, 1000, 2000]);
  });

  it("does not retry client errors", async () => {
    const { fetchImpl, calls } = createFetchMock(() => ({ status: 404, body: { error: { status: 404, message: "nope" } } }));
    const { http } = client(fetchImpl);
    const error = await http.request({ url: "https://api.spotify.com/v1/playlists/x" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PlatformError);
    expect((error as PlatformError).code).toBe("NOT_FOUND");
    expect(calls).toHaveLength(1);
  });

  it("surfaces long Retry-After windows instead of blocking the worker", async () => {
    const { fetchImpl, calls } = createFetchMock(() => ({ status: 429, headers: { "retry-after": "3600" } }));
    const { http, sleep } = client(fetchImpl);
    await expect(http.request({ url: "https://api.spotify.com/v1/me" })).rejects.toMatchObject({ code: "RATE_LIMITED", retryAfterMs: 3_600_000 });
    expect(calls).toHaveLength(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("treats network failures as retryable outages", async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      if (++calls < 3) throw new TypeError("fetch failed");
      return new Response(JSON.stringify({ ok: 1 }), { status: 200 });
    }) as typeof fetch;
    const { http } = client(fetchImpl);
    await expect(http.request({ url: "https://api.spotify.com/v1/me" })).resolves.toMatchObject({ status: 200 });
    expect(calls).toBe(3);
  });

  it("serializes JSON bodies and query parameters", async () => {
    const { fetchImpl, calls } = createFetchMock(() => ({ status: 201, body: { snapshot_id: "s" } }));
    const { http } = client(fetchImpl);
    await http.request({ method: "POST", url: "https://api.spotify.com/v1/x", query: { a: 1, skip: undefined }, json: { uris: ["u"] } });
    expect(calls[0]!.url.search).toBe("?a=1");
    expect(calls[0]!.init.body).toBe(JSON.stringify({ uris: ["u"] }));
  });
});

describe("retry helpers", () => {
  it("parses Retry-After seconds and dates", () => {
    expect(parseRetryAfter("5")).toBe(5000);
    expect(parseRetryAfter("Mon, 14 Sep 2026 12:00:10 GMT", Date.parse("2026-09-14T12:00:00Z"))).toBe(10_000);
    expect(parseRetryAfter(null)).toBeUndefined();
  });

  it("caps backoff delays", () => {
    expect(computeBackoffDelay(10, DEFAULT_RETRY_POLICY, () => 1)).toBe(DEFAULT_RETRY_POLICY.maxDelayMs);
  });
});
