import { PlatformError } from "@/domain/errors";
import type { NormalizedTrack, PlatformAccount, PlaylistEntry, PlaylistSummary } from "@/domain/music";
import { chunk } from "@/lib/async";
import { HttpClient, type HttpClientOptions, type HttpRequest } from "@/lib/http";
import { withAuthRetry } from "../auth-retry";
import type {
  AccessTokenProvider,
  AddTracksOptions,
  AddTracksResult,
  CreatePlaylistInput,
  MusicPlatformAdapter,
  PlatformCapabilities,
  TrackSearchQuery,
  UpdatePlaylistInput,
} from "../types";
import {
  buildSpotifyFreeTextQuery,
  buildSpotifySearchQuery,
  classifySpotifyError,
  mapSpotifyAccount,
  mapSpotifyPlaylist,
  mapSpotifyTrack,
  parseSpotifyTrackUrl,
  spotifyUri,
} from "./spotify-mappers";
import type { SpotifyPaging, SpotifyPlaylist, SpotifyPlaylistEntry, SpotifyTrack, SpotifyUser } from "./spotify-types";

export const SPOTIFY_API_BASE = "https://api.spotify.com/v1";

export const SPOTIFY_CAPABILITIES: PlatformCapabilities = {
  supportsIsrcSearch: true,
  maxAddBatchSize: 100,
  maxRemoveBatchSize: 100,
  removalGranularity: "BY_TRACK",
  visibilities: ["PUBLIC", "PRIVATE"],
  supportsSnapshotToken: true,
  maxSearchQueriesPerTrack: 2,
  recommendedConcurrency: 3,
  maxPlaylistNameLength: 100,
  maxDescriptionLength: 300,
  // added_at is stored with second precision.
  addedAtResolutionMs: 1000,
  supportsInsertPosition: true,
};

/** Search `limit` maximum since February 2026. */
const SEARCH_MAX_LIMIT = 10;
const PAGE_SIZE = 50;

export class SpotifyAdapter implements MusicPlatformAdapter {
  readonly platform = "SPOTIFY" as const;
  readonly capabilities = SPOTIFY_CAPABILITIES;
  private readonly http: HttpClient;
  private account?: PlatformAccount;

  constructor(
    private readonly tokens: AccessTokenProvider,
    options: Pick<HttpClientOptions, "fetchImpl" | "sleep" | "retry"> = {},
  ) {
    this.http = new HttpClient({ platform: "SPOTIFY", classifyError: classifySpotifyError, ...options });
  }

  private call<T>(request: HttpRequest): Promise<T> {
    return withAuthRetry(this.tokens, async (token) => {
      const response = await this.http.request<T>({
        ...request,
        headers: { ...request.headers, Authorization: `Bearer ${token}` },
      });
      return response.data;
    });
  }

  private async paginate<T>(firstUrl: string, operation: string, query?: HttpRequest["query"]): Promise<T[]> {
    const items: T[] = [];
    let url: string | null = firstUrl;
    let isFirst = true;
    while (url) {
      const page: SpotifyPaging<T> = await this.call<SpotifyPaging<T>>({ url, operation, query: isFirst ? query : undefined });
      items.push(...page.items);
      url = page.next;
      isFirst = false;
    }
    return items;
  }

  async getUser(): Promise<PlatformAccount> {
    if (!this.account) {
      const me = await this.call<SpotifyUser>({ url: `${SPOTIFY_API_BASE}/me`, operation: "getUser" });
      this.account = mapSpotifyAccount(me);
    }
    return this.account;
  }

  async getPlaylists(): Promise<PlaylistSummary[]> {
    const me = await this.getUser();
    const playlists = await this.paginate<SpotifyPlaylist | null>(`${SPOTIFY_API_BASE}/me/playlists`, "getPlaylists", {
      limit: PAGE_SIZE,
    });
    return playlists.filter((p): p is SpotifyPlaylist => Boolean(p)).map((p) => mapSpotifyPlaylist(p, me.platformUserId));
  }

  async getPlaylist(playlistId: string): Promise<PlaylistSummary> {
    const me = await this.getUser();
    const playlist = await this.call<SpotifyPlaylist>({
      url: `${SPOTIFY_API_BASE}/playlists/${encodeURIComponent(playlistId)}`,
      operation: "getPlaylist",
    });
    return mapSpotifyPlaylist(playlist, me.platformUserId);
  }

  async getPlaylistSnapshotToken(playlistId: string): Promise<string | null> {
    const result = await this.call<{ snapshot_id?: string }>({
      url: `${SPOTIFY_API_BASE}/playlists/${encodeURIComponent(playlistId)}`,
      query: { fields: "snapshot_id" },
      operation: "getPlaylistSnapshotToken",
    });
    return result.snapshot_id ?? null;
  }

  async getPlaylistTracks(playlistId: string): Promise<PlaylistEntry[]> {
    const rawEntries = await this.paginate<SpotifyPlaylistEntry>(
      `${SPOTIFY_API_BASE}/playlists/${encodeURIComponent(playlistId)}/items`,
      "getPlaylistTracks",
      { limit: PAGE_SIZE, additional_types: "track" },
    );
    const entries: PlaylistEntry[] = [];
    rawEntries.forEach((entry, position) => {
      const raw: SpotifyTrack | null | undefined = entry.item ?? entry.track;
      const track = entry.is_local ? null : mapSpotifyTrack(raw);
      if (!track) return; // local files, episodes and unavailable items can't be migrated
      entries.push({ itemRef: spotifyUri(track), position, addedAt: entry.added_at ?? null, track });
    });
    return entries;
  }

  async createPlaylist(input: CreatePlaylistInput): Promise<PlaylistSummary> {
    const me = await this.getUser();
    const playlist = await this.call<SpotifyPlaylist>({
      method: "POST",
      url: `${SPOTIFY_API_BASE}/me/playlists`,
      operation: "createPlaylist",
      json: {
        name: input.name.slice(0, this.capabilities.maxPlaylistNameLength),
        description: input.description?.slice(0, this.capabilities.maxDescriptionLength) ?? undefined,
        // Spotify has no "unlisted" visibility; anything but PUBLIC becomes private.
        public: input.visibility === "PUBLIC",
      },
    });
    return mapSpotifyPlaylist(playlist, me.platformUserId);
  }

  async updatePlaylist(playlistId: string, input: UpdatePlaylistInput): Promise<void> {
    await this.call<unknown>({
      method: "PUT",
      url: `${SPOTIFY_API_BASE}/playlists/${encodeURIComponent(playlistId)}`,
      operation: "updatePlaylist",
      json: {
        name: input.name?.slice(0, this.capabilities.maxPlaylistNameLength),
        description: input.description?.slice(0, this.capabilities.maxDescriptionLength),
        public: input.visibility === undefined ? undefined : input.visibility === "PUBLIC",
      },
    });
  }

  async addTracks(playlistId: string, tracks: NormalizedTrack[], options: AddTracksOptions = {}): Promise<AddTracksResult> {
    const entries: PlaylistEntry[] = [];
    for (const batch of chunk(tracks, this.capabilities.maxAddBatchSize)) {
      const position = options.position === undefined ? undefined : options.position + entries.length;
      await this.call<{ snapshot_id: string }>({
        method: "POST",
        url: `${SPOTIFY_API_BASE}/playlists/${encodeURIComponent(playlistId)}/items`,
        operation: "addTracks",
        json: { uris: batch.map(spotifyUri), position },
      });
      entries.push(...batch.map((track, index) => ({ itemRef: spotifyUri(track), position: position === undefined ? -1 : position + index, track })));
    }
    return { entries };
  }

  async removeTracks(playlistId: string, entries: ReadonlyArray<Pick<PlaylistEntry, "itemRef">>): Promise<void> {
    const uris = [...new Set(entries.map((e) => e.itemRef))];
    for (const batch of chunk(uris, this.capabilities.maxRemoveBatchSize)) {
      await this.call<{ snapshot_id: string }>({
        method: "DELETE",
        url: `${SPOTIFY_API_BASE}/playlists/${encodeURIComponent(playlistId)}/items`,
        operation: "removeTracks",
        json: { items: batch.map((uri) => ({ uri })) },
      });
    }
  }

  async searchTracks(query: TrackSearchQuery, options: { limit?: number } = {}): Promise<NormalizedTrack[]> {
    const limit = Math.min(options.limit ?? SEARCH_MAX_LIMIT, SEARCH_MAX_LIMIT);
    const run = async (q: string) => {
      const result = await this.call<{ tracks?: SpotifyPaging<SpotifyTrack> }>({
        url: `${SPOTIFY_API_BASE}/search`,
        query: { q, type: "track", limit },
        operation: "searchTracks",
      });
      return (result.tracks?.items ?? []).map(mapSpotifyTrack).filter((t): t is NormalizedTrack => t !== null);
    };

    const results = await run(buildSpotifySearchQuery(query));
    if (results.length > 0 || query.isrc) return results;
    // Field filters are strict; fall back to free text (Spotify has no daily search quota).
    return run(buildSpotifyFreeTextQuery(query));
  }

  async getTrack(externalId: string): Promise<NormalizedTrack | null> {
    try {
      const track = await this.call<SpotifyTrack>({
        url: `${SPOTIFY_API_BASE}/tracks/${encodeURIComponent(externalId)}`,
        operation: "getTrack",
      });
      return mapSpotifyTrack(track);
    } catch (error) {
      if (error instanceof PlatformError && (error.code === "NOT_FOUND" || error.code === "BAD_REQUEST")) return null;
      throw error;
    }
  }

  parseTrackUrl(url: string): string | null {
    return parseSpotifyTrackUrl(url);
  }
}
