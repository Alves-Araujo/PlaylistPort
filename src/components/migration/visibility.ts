import type { Visibility } from "@/domain/music";
import type { Platform } from "@/domain/platform";

/** Visibility options each platform supports (Spotify has no "unlisted"). */
export const VISIBILITY_OPTIONS: Partial<Record<Platform, Array<{ value: Visibility; label: string }>>> = {
  SPOTIFY: [
    { value: "PRIVATE", label: "Private" },
    { value: "PUBLIC", label: "Public" },
  ],
  YOUTUBE: [
    { value: "PRIVATE", label: "Private" },
    { value: "UNLISTED", label: "Unlisted" },
    { value: "PUBLIC", label: "Public" },
  ],
};

export function visibilityOptions(platform: Platform) {
  return VISIBILITY_OPTIONS[platform] ?? [{ value: "PRIVATE" as const, label: "Private" }];
}
