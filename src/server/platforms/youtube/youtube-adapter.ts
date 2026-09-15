import { PlatformError, QuotaExceededError } from "@/domain/errors";
import type { NormalizedTrack, PlatformAccount, PlaylistEntry, PlaylistSummary } from "@/domain/music";
import { chunk } from "@/lib/async";
import { HttpClient, type HttpClientOptions, type HttpRequest } from "@/lib/http";
import type { QuotaLedger } from "../../quota/quota-ledger";
import { withAuthRetry } from "../auth-retry";
import type {
  AccessTokenProvider,
  AddTracksOptions,
  AddTracksResult,
  CreatePlaylistInput,
  MusicPlatformAdapter,
  PlatformCapabilities,
  RequestPriority,
  TrackSearchQuery,
  UpdatePlaylistInput,
} from "../types";
import {
  classifyYouTubeError,
  mapYouTubePlaylist,
  mapYouTubeVideo,
  parseYouTubeVideoUrl,
  visibilityToPrivacy,
} from "./youtube-mappers";
import type { YtChannel, YtListResponse, YtPlaylist, YtPlaylistItem, YtSearchResult, YtVideo } from "./youtube-types";

export const YOUTUBE_API_BASE = "https://www.googleapis.com/youtube/v3";

/** Quota buckets (June 2026): search.list has its own daily call limit. */
export type YouTubeQuotaBucket = "default" | "search";

/** https://developers.google.com/youtube/v3/determine_quota_cost */
export const YOUTUBE_QUOTA_COST = { read: 1, search: 1, write: 50 } as const;

export const YOUTUBE_CAPABILITIES: PlatformCapabilities = {
  supportsIsrcSearch: false,
  maxAddBatchSize: 1,
  maxRemoveBatchSize: 1,
  removalGranularity: "BY_ENTRY",
  visibilities: ["PUBLIC", "UNLISTED", "PRIVATE"],
  supportsSnapshotToken: false,
  // Each search consumes one of ~100 daily calls shared by all users.
  maxSearchQueriesPerTrack: 1,
  recommendedConcurrency: 1,
  maxPlaylistNameLength: 150,
  maxDescriptionLength: 5000,
  // snippet.publishedAt of a playlist item is stored with second precision.
  addedAtResolutionMs: 1000,
  supportsInsertPosition: true,
};

const PAGE_SIZE = 50;
/** Music category; keeps search results focused on songs. */
const MUSIC_CATEGORY_ID = "10";
const UNAVAILABLE_TITLES = new Set(["Deleted video", "Private video"]);

export interface YouTubeAdapterOptions extends Pick<HttpClientOptions, "fetchImpl" | "sleep" | "retry"> {
  quota: QuotaLedger;
  priority: RequestPriority;
}

export class YouTubeAdapter implements MusicPlatformAdapter {
  readonly platform = "YOUTUBE" as const;
  readonly capabilities = YOUTUBE_CAPABILITIES;
  private readonly http: HttpClient;
  private channel?: YtChannel | null;

  constructor(
    private readonly tokens: AccessTokenProvider,
    private readonly options: YouTubeAdapterOptions,
  ) {
    const { quota: _quota, priority: _priority, ...httpOptions } = options;
    this.http = new HttpClient({ platform: "YOUTUBE", classifyError: classifyYouTubeError, ...httpOptions });
  }

  /** Every request is charged to the local quota ledger before it is sent. */
  private call<T>(request: HttpRequest, bucket: YouTubeQuotaBucket, units: number): Promise<T> {
    return withAuthRetry(this.tokens, async (token) => {
      await this.options.quota.consume(bucket, units, this.options.priority);
      try {
        const response = await this.http.request<T>({
          ...request,
          headers: { ...request.headers, Authorization: `Bearer ${token}` },
        });
        return response.data;
      } catch (error) {
        if (error instanceof PlatformError && error.code === "QUOTA_EXCEEDED" && !(error instanceof QuotaExceededError)) {
          const resetAt = await this.options.quota.markExhausted(bucket);
          throw new QuotaExceededError({ platform: "YOUTUBE", bucket, resetAt, message: error.message, cause: error });
        }
        throw error;
      }
    });
  }

  private async listAll<T>(url: string, query: HttpRequest["query"], operation: string): Promise<T[]> {
    const items: T[] = [];
    let pageToken: string | undefined;
    do {
      const page: YtListResponse<T> = await this.call<YtListResponse<T>>(
        { url, query: { ...query, maxResults: PAGE_SIZE, pageToken }, operation },
        "default",
        YOUTUBE_QUOTA_COST.read,
      );
      items.push(...(page.items ?? []));
      pageToken = page.nextPageToken;
    } while (pageToken);
    return items;
  }

  private async ownChannel(): Promise<YtChannel | null> {
    if (this.channel === undefined) {
      const response = await this.call<YtListResponse<YtChannel>>(
        { url: `${YOUTUBE_API_BASE}/channels`, query: { part: "snippet", mine: true }, operation: "getChannel" },
        "default",
        YOUTUBE_QUOTA_COST.read,
      );
      this.channel = response.items?.[0] ?? null;
    }
    return this.channel;
  }

  private async getVideos(ids: string[]): Promise<Map<string, YtVideo>> {
    const videos = new Map<string, YtVideo>();
    for (const batch of chunk([...new Set(ids)], PAGE_SIZE)) {
      const response = await this.call<YtListResponse<YtVideo>>(
        {
          url: `${YOUTUBE_API_BASE}/videos`,
          query: { part: "snippet,contentDetails", id: batch.join(","), maxResults: PAGE_SIZE },
          operation: "getVideos",
        },
        "default",
        YOUTUBE_QUOTA_COST.read,
      );
      for (const video of response.items ?? []) videos.set(video.id, video);
    }
    return videos;
  }

  async getUser(): Promise<PlatformAccount> {
    const channel = await this.ownChannel();
    if (!channel) {
      throw new PlatformError({
        platform: "YOUTUBE",
        code: "FORBIDDEN",
        reason: "channelNotFound",
        message: "Authenticated Google account has no YouTube channel.",
        userMessage: "Sua conta Google precisa de um canal do YouTube para criar playlists.",
      });
    }
    return {
      externalAccountId: channel.id,
      platformUserId: channel.id,
      displayName: channel.snippet?.title ?? "YouTube channel",
      avatarUrl: channel.snippet?.thumbnails?.default?.url ?? null,
    };
  }

  async getPlaylists(): Promise<PlaylistSummary[]> {
    const playlists = await this.listAll<YtPlaylist>(
      `${YOUTUBE_API_BASE}/playlists`,
      { part: "snippet,contentDetails,status", mine: true },
      "getPlaylists",
    );
    return playlists.map((p) => mapYouTubePlaylist(p, null));
  }

  async getPlaylist(playlistId: string): Promise<PlaylistSummary> {
    const response = await this.call<YtListResponse<YtPlaylist>>(
      {
        url: `${YOUTUBE_API_BASE}/playlists`,
        query: { part: "snippet,contentDetails,status", id: playlistId },
        operation: "getPlaylist",
      },
      "default",
      YOUTUBE_QUOTA_COST.read,
    );
    const playlist = response.items?.[0];
    if (!playlist) {
      throw new PlatformError({ platform: "YOUTUBE", code: "NOT_FOUND", message: `Playlist ${playlistId} not found.` });
    }
    const channel = await this.ownChannel();
    return mapYouTubePlaylist(playlist, channel?.id ?? null);
  }

  /** YouTube offers no reliable cheap change token for playlist contents. */
  async getPlaylistSnapshotToken(): Promise<string | null> {
    return null;
  }

  async getPlaylistTracks(playlistId: string): Promise<PlaylistEntry[]> {
    const items = await this.listAll<YtPlaylistItem>(
      `${YOUTUBE_API_BASE}/playlistItems`,
      { part: "snippet,contentDetails,status", playlistId },
      "getPlaylistTracks",
    );
    const playable = items.filter((item) => {
      const videoId = item.contentDetails?.videoId ?? item.snippet?.resourceId?.videoId;
      return Boolean(videoId) && !UNAVAILABLE_TITLES.has(item.snippet?.title ?? "");
    });
    const videos = await this.getVideos(
      playable.map((item) => (item.contentDetails?.videoId ?? item.snippet?.resourceId?.videoId)!),
    );

    const entries: PlaylistEntry[] = [];
    for (const item of playable) {
      const video = videos.get((item.contentDetails?.videoId ?? item.snippet?.resourceId?.videoId)!);
      if (!video) continue; // removed or region-blocked since it was added
      entries.push({
        itemRef: item.id,
        position: item.snippet?.position ?? entries.length,
        addedAt: item.snippet?.publishedAt ?? null,
        track: mapYouTubeVideo(video),
      });
    }
    return entries;
  }

  async createPlaylist(input: CreatePlaylistInput): Promise<PlaylistSummary> {
    const playlist = await this.call<YtPlaylist>(
      {
        method: "POST",
        url: `${YOUTUBE_API_BASE}/playlists`,
        query: { part: "snippet,status" },
        operation: "createPlaylist",
        json: {
          snippet: {
            title: input.name.slice(0, this.capabilities.maxPlaylistNameLength),
            description: input.description?.slice(0, this.capabilities.maxDescriptionLength) ?? "",
          },
          status: { privacyStatus: visibilityToPrivacy(input.visibility) },
        },
      },
      "default",
      YOUTUBE_QUOTA_COST.write,
    );
    return mapYouTubePlaylist(playlist, null);
  }

  async updatePlaylist(playlistId: string, input: UpdatePlaylistInput): Promise<void> {
    const current = await this.getPlaylist(playlistId);
    await this.call<YtPlaylist>(
      {
        method: "PUT",
        url: `${YOUTUBE_API_BASE}/playlists`,
        query: { part: "snippet,status" },
        operation: "updatePlaylist",
        json: {
          id: playlistId,
          snippet: {
            title: (input.name ?? current.name).slice(0, this.capabilities.maxPlaylistNameLength),
            description: (input.description ?? current.description ?? "").slice(0, this.capabilities.maxDescriptionLength),
          },
          status: { privacyStatus: visibilityToPrivacy(input.visibility ?? current.visibility) },
        },
      },
      "default",
      YOUTUBE_QUOTA_COST.write,
    );
  }

  async addTracks(playlistId: string, tracks: NormalizedTrack[], options: AddTracksOptions = {}): Promise<AddTracksResult> {
    const entries: PlaylistEntry[] = [];
    let position = options.position;
    for (const track of tracks) {
      const insert = (at: number | undefined) =>
        this.call<YtPlaylistItem>(
          {
            method: "POST",
            url: `${YOUTUBE_API_BASE}/playlistItems`,
            query: { part: "snippet" },
            operation: "addTracks",
            json: {
              snippet: {
                playlistId,
                resourceId: { kind: "youtube#video", videoId: track.externalId },
                ...(at === undefined ? {} : { position: at }),
              },
            },
          },
          "default",
          YOUTUBE_QUOTA_COST.write,
        );

      let item: YtPlaylistItem;
      try {
        item = await insert(position);
      } catch (error) {
        // Playlists not sorted manually reject explicit positions; append instead.
        if (position === undefined || !(error instanceof PlatformError) || error.reason !== "manualSortRequired") throw error;
        position = undefined;
        item = await insert(undefined);
      }
      entries.push({ itemRef: item.id, position: item.snippet?.position ?? -1, track });
      if (position !== undefined) position++;
    }
    return { entries };
  }

  async removeTracks(_playlistId: string, entries: ReadonlyArray<Pick<PlaylistEntry, "itemRef">>): Promise<void> {
    for (const entry of entries) {
      try {
        await this.call<unknown>(
          {
            method: "DELETE",
            url: `${YOUTUBE_API_BASE}/playlistItems`,
            query: { id: entry.itemRef },
            operation: "removeTracks",
          },
          "default",
          YOUTUBE_QUOTA_COST.write,
        );
      } catch (error) {
        // Already gone: removal is idempotent.
        if (!(error instanceof PlatformError && error.code === "NOT_FOUND")) throw error;
      }
    }
  }

  async searchTracks(query: TrackSearchQuery, options: { limit?: number } = {}): Promise<NormalizedTrack[]> {
    const q = [query.artists[0], query.title].filter(Boolean).join(" ").trim();
    if (!q) return [];
    const response = await this.call<YtListResponse<YtSearchResult>>(
      {
        url: `${YOUTUBE_API_BASE}/search`,
        query: {
          part: "id",
          type: "video",
          videoCategoryId: MUSIC_CATEGORY_ID,
          maxResults: Math.min(options.limit ?? 10, 10),
          q,
        },
        operation: "searchTracks",
      },
      "search",
      YOUTUBE_QUOTA_COST.search,
    );
    const ids = (response.items ?? []).map((r) => r.id.videoId).filter((id): id is string => Boolean(id));
    if (ids.length === 0) return [];
    const videos = await this.getVideos(ids);
    return ids.map((id) => videos.get(id)).filter((v): v is YtVideo => Boolean(v)).map(mapYouTubeVideo);
  }

  async getTrack(externalId: string): Promise<NormalizedTrack | null> {
    const videos = await this.getVideos([externalId]);
    const video = videos.get(externalId);
    return video ? mapYouTubeVideo(video) : null;
  }

  parseTrackUrl(url: string): string | null {
    return parseYouTubeVideoUrl(url);
  }
}
