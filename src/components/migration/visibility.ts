import type { Visibility } from "@/domain/music";
import type { Platform } from "@/domain/platform";

/** Visibility options each platform supports (Spotify has no "unlisted"). */
export const VISIBILITY_OPTIONS: Partial<Record<Platform, Array<{ value: Visibility; label: string }>>> = {
  SPOTIFY: [
    { value: "PRIVATE", label: "Privada" },
    { value: "PUBLIC", label: "Pública" },
  ],
  YOUTUBE: [
    { value: "PRIVATE", label: "Privada" },
    { value: "UNLISTED", label: "Não listada" },
    { value: "PUBLIC", label: "Pública" },
  ],
};

export function visibilityOptions(platform: Platform) {
  return VISIBILITY_OPTIONS[platform] ?? [{ value: "PRIVATE" as const, label: "Privada" }];
}
