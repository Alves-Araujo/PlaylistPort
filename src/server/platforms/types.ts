import type { NormalizedTrack, PlatformAccount, PlaylistEntry, PlaylistSummary, Visibility } from "@/domain/music";
import type { Platform } from "@/domain/platform";

export interface PlatformCapabilities {
  /** Whether searchTracks honours `isrc` queries. */
  supportsIsrcSearch: boolean;
  maxAddBatchSize: number;
  maxRemoveBatchSize: number;
  /**
   * BY_TRACK: removing a track removes every occurrence (Spotify removes by URI).
   * BY_ENTRY: removes one playlist entry (YouTube removes by playlistItem id).
   */
  removalGranularity: "BY_TRACK" | "BY_ENTRY";
  visibilities: readonly Visibility[];
  /** Cheap change token available (Spotify snapshot_id). */
  supportsSnapshotToken: boolean;
  /** Search queries the matcher may issue per track. Keep at 1 for quota-bound platforms. */
  maxSearchQueriesPerTrack: number;
  /** Parallel matching operations recommended for this platform. */
  recommendedConcurrency: number;
  maxPlaylistNameLength: number;
  maxDescriptionLength: number;
  /**
   * Precision of the platform's "date added" field. Consecutive adds are spaced by this much so
   * "recently added" sorting reproduces the source order (tracks added in one request tie).
   * 0 means no spacing is needed.
   */
  addedAtResolutionMs: number;
  /** addTracks honours `options.position` (insert at an index instead of appending). */
  supportsInsertPosition: boolean;
}

export interface CreatePlaylistInput {
  name: string;
  description?: string | null;
  visibility: Visibility;
}

export interface UpdatePlaylistInput {
  name?: string;
  description?: string | null;
  visibility?: Visibility;
}

export interface TrackSearchQuery {
  title: string;
  artists: string[];
  album?: string | null;
  durationMs?: number | null;
  isrc?: string | null;
}

export interface AddTracksOptions {
  /** Zero-based index where the first track is inserted; omitted = append. */
  position?: number;
}

export interface AddTracksResult {
  /** Entries created in the playlist, in the same order as the input tracks. */
  entries: PlaylistEntry[];
}

/** Background jobs must leave headroom for interactive requests on quota-bound platforms. */
export type RequestPriority = "interactive" | "background";

/**
 * Contract every music platform integration implements.
 * The rest of the application depends only on this interface.
 */
export interface MusicPlatformAdapter {
  readonly platform: Platform;
  readonly capabilities: PlatformCapabilities;

  getUser(): Promise<PlatformAccount>;
  getPlaylists(): Promise<PlaylistSummary[]>;
  getPlaylist(playlistId: string): Promise<PlaylistSummary>;
  getPlaylistTracks(playlistId: string): Promise<PlaylistEntry[]>;
  /** Returns a token that changes whenever the playlist changes, or null when unsupported. */
  getPlaylistSnapshotToken(playlistId: string): Promise<string | null>;
  createPlaylist(input: CreatePlaylistInput): Promise<PlaylistSummary>;
  updatePlaylist(playlistId: string, input: UpdatePlaylistInput): Promise<void>;
  addTracks(playlistId: string, tracks: NormalizedTrack[], options?: AddTracksOptions): Promise<AddTracksResult>;
  removeTracks(playlistId: string, entries: ReadonlyArray<Pick<PlaylistEntry, "itemRef">>): Promise<void>;
  searchTracks(query: TrackSearchQuery, options?: { limit?: number }): Promise<NormalizedTrack[]>;
  getTrack(externalId: string): Promise<NormalizedTrack | null>;
  /** Extracts a track id from a user-provided link, or null when the link isn't for this platform. */
  parseTrackUrl(url: string): string | null;
}

export interface OAuthTokens {
  accessToken: string;
  refreshToken?: string | null;
  expiresAt: Date;
  scopes: string[];
}

/**
 * OAuth side of an integration ("authenticate()"). Separated from the adapter because
 * it runs before a connection (and its tokens) exists.
 */
export interface PlatformAuthProvider {
  readonly platform: Platform;
  readonly scopes: readonly string[];
  isConfigured(): boolean;
  buildAuthorizationUrl(params: { state: string; codeChallenge: string; redirectUri: string }): string;
  exchangeCode(params: { code: string; codeVerifier: string; redirectUri: string }): Promise<OAuthTokens>;
  refresh(refreshToken: string): Promise<OAuthTokens>;
  /** Revokes the grant at the provider when supported. */
  revoke(tokens: { accessToken?: string | null; refreshToken?: string | null }): Promise<{ revoked: boolean }>;
  fetchAccount(accessToken: string): Promise<PlatformAccount>;
}

export interface AccessTokenProvider {
  getAccessToken(): Promise<string>;
  /** Forces a refresh (used after a 401). */
  refreshAccessToken(): Promise<string>;
}
