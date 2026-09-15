/** Subset of Spotify Web API payloads used by PlaylistPort (post February 2026 schema). */

export interface SpotifyImage {
  url: string;
  width?: number | null;
  height?: number | null;
}

export interface SpotifyUser {
  id: string;
  /** Stable pseudonymous id (added May 2026). Preferred for account linking. */
  account_id?: string;
  display_name?: string | null;
  images?: SpotifyImage[] | null;
}

export interface SpotifyArtist {
  id?: string | null;
  name: string;
}

export interface SpotifyTrack {
  type?: string;
  id: string | null;
  uri: string;
  name: string;
  artists: SpotifyArtist[];
  album?: { name?: string; images?: SpotifyImage[] | null } | null;
  duration_ms?: number;
  explicit?: boolean;
  external_ids?: { isrc?: string } | null;
  external_urls?: { spotify?: string } | null;
  is_local?: boolean;
}

export interface SpotifyPlaylist {
  id: string;
  name: string;
  description?: string | null;
  images?: SpotifyImage[] | null;
  owner?: { id: string; display_name?: string | null } | null;
  public?: boolean | null;
  collaborative?: boolean;
  snapshot_id?: string;
  /** Renamed from `tracks` in February 2026. */
  items?: { total?: number } | null;
  tracks?: { total?: number } | null;
  external_urls?: { spotify?: string } | null;
}

export interface SpotifyPlaylistEntry {
  added_at?: string | null;
  is_local?: boolean;
  /** Renamed from `track` in February 2026. */
  item?: SpotifyTrack | null;
  track?: SpotifyTrack | null;
}

export interface SpotifyPaging<T> {
  items: T[];
  next: string | null;
  total?: number;
}
