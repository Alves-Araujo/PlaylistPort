import { PlatformError } from "@/domain/errors";
import type { NormalizedTrack, PlatformAccount, PlaylistEntry, PlaylistSummary } from "@/domain/music";
import { sleep } from "@/lib/async";
import { normalizeText } from "../../matching/normalize";
import { SPOTIFY_CAPABILITIES } from "../spotify/spotify-adapter";
import { parseSpotifyTrackUrl } from "../spotify/spotify-mappers";
import type {
  AddTracksOptions,
  AddTracksResult,
  CreatePlaylistInput,
  MusicPlatformAdapter,
  TrackSearchQuery,
  UpdatePlaylistInput,
} from "../types";
import { YOUTUBE_CAPABILITIES } from "../youtube/youtube-adapter";
import { parseYouTubeVideoUrl } from "../youtube/youtube-mappers";
import {
  SANDBOX_SPOTIFY_TRACKS,
  SANDBOX_YOUTUBE_TRACKS,
  type SandboxPlaylistState,
  type SandboxState,
} from "./catalog";

export type SandboxPlatform = "SPOTIFY" | "YOUTUBE";

export interface SandboxStore {
  read(): Promise<SandboxState>;
  update<T>(mutate: (state: SandboxState) => T): Promise<T>;
}

export class InMemorySandboxStore implements SandboxStore {
  constructor(private state: SandboxState) {}

  async read(): Promise<SandboxState> {
    return structuredClone(this.state);
  }

  async update<T>(mutate: (state: SandboxState) => T): Promise<T> {
    const draft = structuredClone(this.state);
    const result = mutate(draft);
    this.state = draft;
    return result;
  }
}

/**
 * Local-development adapter that behaves like the real platform (capabilities, removal
 * semantics, change tokens) over fixture data. Never used in production.
 */
export class SandboxAdapter implements MusicPlatformAdapter {
  readonly capabilities;
  private readonly catalog: Map<string, NormalizedTrack>;

  constructor(
    readonly platform: SandboxPlatform,
    private readonly store: SandboxStore,
    private readonly account: PlatformAccount,
    private readonly options: { latencyMs?: number } = {},
  ) {
    this.capabilities = platform === "SPOTIFY" ? SPOTIFY_CAPABILITIES : YOUTUBE_CAPABILITIES;
    const tracks = platform === "SPOTIFY" ? SANDBOX_SPOTIFY_TRACKS : SANDBOX_YOUTUBE_TRACKS;
    this.catalog = new Map(tracks.map((t) => [t.externalId, t]));
  }

  private async delay(multiplier = 1): Promise<void> {
    const ms = (this.options.latencyMs ?? 0) * multiplier;
    if (ms > 0) await sleep(ms);
  }

  private summary(playlist: SandboxPlaylistState): PlaylistSummary {
    return {
      platform: this.platform,
      externalId: playlist.id,
      name: playlist.name,
      description: playlist.description,
      imageUrl: null,
      trackCount: playlist.entries.length,
      ownerName: this.account.displayName,
      isOwner: true,
      canEdit: true,
      canReadItems: true,
      visibility: playlist.visibility,
      snapshotToken: this.platform === "SPOTIFY" ? `v${playlist.version}` : null,
      url: null,
    };
  }

  private findPlaylist(state: SandboxState, playlistId: string): SandboxPlaylistState {
    const playlist = state.playlists.find((p) => p.id === playlistId);
    if (!playlist) {
      throw new PlatformError({ platform: this.platform, code: "NOT_FOUND", message: `Sandbox playlist ${playlistId} not found.` });
    }
    return playlist;
  }

  async getUser(): Promise<PlatformAccount> {
    return this.account;
  }

  async getPlaylists(): Promise<PlaylistSummary[]> {
    await this.delay();
    const state = await this.store.read();
    return state.playlists.map((p) => this.summary(p));
  }

  async getPlaylist(playlistId: string): Promise<PlaylistSummary> {
    await this.delay();
    return this.summary(this.findPlaylist(await this.store.read(), playlistId));
  }

  async getPlaylistSnapshotToken(playlistId: string): Promise<string | null> {
    if (this.platform !== "SPOTIFY") return null;
    return `v${this.findPlaylist(await this.store.read(), playlistId).version}`;
  }

  async getPlaylistTracks(playlistId: string): Promise<PlaylistEntry[]> {
    await this.delay(2);
    const playlist = this.findPlaylist(await this.store.read(), playlistId);
    return playlist.entries.flatMap((entry, position) => {
      const track = this.catalog.get(entry.trackId);
      return track ? [{ itemRef: entry.itemRef, position, addedAt: entry.addedAt ?? null, track }] : [];
    });
  }

  async createPlaylist(input: CreatePlaylistInput): Promise<PlaylistSummary> {
    await this.delay(2);
    const playlist = await this.store.update((state) => {
      state.sequence += 1;
      const created: SandboxPlaylistState = {
        id: `sbpl_${state.sequence}`,
        name: input.name.slice(0, this.capabilities.maxPlaylistNameLength),
        description: input.description ?? null,
        visibility: this.capabilities.visibilities.includes(input.visibility) ? input.visibility : "PRIVATE",
        version: 1,
        entries: [],
      };
      state.playlists.push(created);
      return created;
    });
    return this.summary(playlist);
  }

  async updatePlaylist(playlistId: string, input: UpdatePlaylistInput): Promise<void> {
    await this.store.update((state) => {
      const playlist = this.findPlaylist(state, playlistId);
      if (input.name !== undefined) playlist.name = input.name;
      if (input.description !== undefined) playlist.description = input.description;
      if (input.visibility !== undefined) playlist.visibility = input.visibility;
      playlist.version += 1;
    });
  }

  async addTracks(playlistId: string, tracks: NormalizedTrack[], options: AddTracksOptions = {}): Promise<AddTracksResult> {
    await this.delay(3);
    return this.store.update((state) => {
      const playlist = this.findPlaylist(state, playlistId);
      const entries: PlaylistEntry[] = tracks.map((track, offset) => {
        const known = this.catalog.get(track.externalId);
        if (!known) {
          throw new PlatformError({ platform: this.platform, code: "BAD_REQUEST", message: `Unknown sandbox track ${track.externalId}.` });
        }
        state.sequence += 1;
        const itemRef = this.platform === "SPOTIFY" ? known.uri! : `sbi_${state.sequence}`;
        const index =
          options.position === undefined ? playlist.entries.length : Math.min(Math.max(options.position + offset, 0), playlist.entries.length);
        playlist.entries.splice(index, 0, { itemRef, trackId: known.externalId, addedAt: new Date().toISOString() });
        return { itemRef, position: index, track: known };
      });
      playlist.version += 1;
      return { entries };
    });
  }

  async removeTracks(playlistId: string, entries: ReadonlyArray<Pick<PlaylistEntry, "itemRef">>): Promise<void> {
    await this.delay(2);
    const refs = new Set(entries.map((e) => e.itemRef));
    await this.store.update((state) => {
      const playlist = this.findPlaylist(state, playlistId);
      const before = playlist.entries.length;
      // Spotify semantics: a URI removes every occurrence. YouTube: one entry per id.
      playlist.entries = playlist.entries.filter((entry) => !refs.has(entry.itemRef));
      if (playlist.entries.length !== before) playlist.version += 1;
    });
  }

  async searchTracks(query: TrackSearchQuery, options: { limit?: number } = {}): Promise<NormalizedTrack[]> {
    await this.delay();
    const limit = Math.min(options.limit ?? 10, 10);
    if (query.isrc) {
      if (!this.capabilities.supportsIsrcSearch) return [];
      return [...this.catalog.values()].filter((t) => t.isrc === query.isrc).slice(0, limit);
    }
    const tokens = normalizeText([query.artists[0] ?? "", query.title].join(" ")).split(" ").filter(Boolean);
    if (tokens.length === 0) return [];
    return [...this.catalog.values()]
      .map((track) => {
        const haystack = new Set(
          normalizeText([track.meta?.channelTitle, track.meta?.rawTitle ?? track.title, ...track.artists].join(" ")).split(" "),
        );
        return { track, relevance: tokens.filter((t) => haystack.has(t)).length / tokens.length };
      })
      .filter((r) => r.relevance >= 0.6)
      .sort((a, b) => b.relevance - a.relevance)
      .slice(0, limit)
      .map((r) => r.track);
  }

  async getTrack(externalId: string): Promise<NormalizedTrack | null> {
    return this.catalog.get(externalId) ?? null;
  }

  parseTrackUrl(url: string): string | null {
    return this.platform === "SPOTIFY" ? parseSpotifyTrackUrl(url) : parseYouTubeVideoUrl(url);
  }

  /** Development helper: simulates a user editing the playlist directly on the platform. */
  async simulateUserChange(playlistId: string): Promise<{ action: "added" | "removed"; track: NormalizedTrack }> {
    return this.store.update((state) => {
      const playlist = this.findPlaylist(state, playlistId);
      const present = new Set(playlist.entries.map((e) => e.trackId));
      const candidates = [...this.catalog.values()].filter((t) => !present.has(t.externalId));
      const shouldRemove = playlist.entries.length > 3 && (candidates.length === 0 || state.sequence % 3 === 0);
      state.sequence += 1;
      playlist.version += 1;
      if (shouldRemove) {
        const [removed] = playlist.entries.splice(state.sequence % playlist.entries.length, 1);
        return { action: "removed" as const, track: this.catalog.get(removed!.trackId)! };
      }
      const track = candidates[state.sequence % candidates.length]!;
      playlist.entries.push({ itemRef: this.platform === "SPOTIFY" ? track.uri! : `sbi_${state.sequence}`, trackId: track.externalId });
      return { action: "added" as const, track };
    });
  }
}
