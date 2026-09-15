/**
 * Platform identifiers are intentionally generic so that new integrations
 * (Apple Music, Deezer, Tidal, Amazon Music...) only need a new adapter.
 * Keep in sync with the `Platform` enum in prisma/schema.prisma.
 */
export const PLATFORMS = [
  "SPOTIFY",
  "YOUTUBE",
  "APPLE_MUSIC",
  "DEEZER",
  "TIDAL",
  "AMAZON_MUSIC",
] as const;

export type Platform = (typeof PLATFORMS)[number];

export interface PlatformInfo {
  id: Platform;
  name: string;
  /** Path segment used in URLs (e.g. /api/auth/spotify/connect). */
  slug: string;
  /** Whether an adapter exists in this version. */
  available: boolean;
  /** Roadmap milestone for platforms that are not available yet. */
  roadmap?: string;
  /** Short, neutral description. No brand assets are used to avoid implying partnership. */
  description: string;
}

export const PLATFORM_INFO: Record<Platform, PlatformInfo> = {
  SPOTIFY: {
    id: "SPOTIFY",
    name: "Spotify",
    slug: "spotify",
    available: true,
    description: "Leia e edite playlists que você criou ou em que colabora.",
  },
  YOUTUBE: {
    id: "YOUTUBE",
    name: "YouTube Music",
    slug: "youtube",
    available: true,
    description: "Playlists do YouTube, que também aparecem na sua biblioteca do YouTube Music.",
  },
  APPLE_MUSIC: {
    id: "APPLE_MUSIC",
    name: "Apple Music",
    slug: "apple-music",
    available: false,
    roadmap: "V4",
    description: "Integração planejada.",
  },
  DEEZER: {
    id: "DEEZER",
    name: "Deezer",
    slug: "deezer",
    available: false,
    roadmap: "V5",
    description: "Integração planejada.",
  },
  TIDAL: {
    id: "TIDAL",
    name: "Tidal",
    slug: "tidal",
    available: false,
    roadmap: "V6",
    description: "Integração planejada.",
  },
  AMAZON_MUSIC: {
    id: "AMAZON_MUSIC",
    name: "Amazon Music",
    slug: "amazon-music",
    available: false,
    roadmap: "V7",
    description: "Integração planejada.",
  },
};

export function isPlatform(value: unknown): value is Platform {
  return typeof value === "string" && (PLATFORMS as readonly string[]).includes(value);
}

export function platformFromSlug(slug: string): Platform | null {
  const match = PLATFORMS.find((p) => PLATFORM_INFO[p].slug === slug.toLowerCase());
  return match ?? null;
}

export function platformName(platform: Platform): string {
  return PLATFORM_INFO[platform].name;
}
