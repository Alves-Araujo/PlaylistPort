/** Subset of YouTube Data API v3 payloads used by PlaylistPort. */

export interface YtThumbnail {
  url: string;
}

export interface YtThumbnails {
  default?: YtThumbnail;
  medium?: YtThumbnail;
  high?: YtThumbnail;
  standard?: YtThumbnail;
  maxres?: YtThumbnail;
}

export type YtPrivacyStatus = "public" | "unlisted" | "private";

export interface YtPlaylist {
  id: string;
  snippet?: {
    title: string;
    description?: string;
    channelId?: string;
    channelTitle?: string;
    thumbnails?: YtThumbnails;
  };
  contentDetails?: { itemCount?: number };
  status?: { privacyStatus?: YtPrivacyStatus };
}

export interface YtPlaylistItem {
  id: string;
  snippet?: {
    title?: string;
    position?: number;
    publishedAt?: string;
    videoOwnerChannelTitle?: string;
    resourceId?: { kind?: string; videoId?: string };
  };
  contentDetails?: { videoId?: string };
  status?: { privacyStatus?: string };
}

export interface YtVideo {
  id: string;
  snippet?: {
    title: string;
    channelTitle?: string;
    categoryId?: string;
    thumbnails?: YtThumbnails;
  };
  contentDetails?: { duration?: string };
}

export interface YtSearchResult {
  id: { kind: string; videoId?: string };
}

export interface YtChannel {
  id: string;
  snippet?: { title: string; thumbnails?: YtThumbnails };
}

export interface YtListResponse<T> {
  items?: T[];
  nextPageToken?: string;
}

export interface YtErrorBody {
  error?: {
    code?: number;
    message?: string;
    status?: string;
    errors?: Array<{ reason?: string; message?: string; domain?: string }>;
  };
}
