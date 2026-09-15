import { PLATFORM_INFO, type Platform } from "@/domain/platform";
import { cn } from "@/lib/cn";

/**
 * Neutral monogram used instead of official logos, so the UI never suggests a partnership.
 * Production deployments must follow each platform's attribution guidelines where they apply.
 */
const TINTS: Record<Platform, string> = {
  SPOTIFY: "bg-emerald-500/12 text-emerald-700 ring-emerald-600/20 dark:text-emerald-300",
  YOUTUBE: "bg-rose-500/12 text-rose-700 ring-rose-600/20 dark:text-rose-300",
  APPLE_MUSIC: "bg-pink-500/12 text-pink-700 ring-pink-600/20 dark:text-pink-300",
  DEEZER: "bg-violet-500/12 text-violet-700 ring-violet-600/20 dark:text-violet-300",
  TIDAL: "bg-zinc-500/12 text-zinc-700 ring-zinc-600/20 dark:text-zinc-300",
  AMAZON_MUSIC: "bg-sky-500/12 text-sky-700 ring-sky-600/20 dark:text-sky-300",
};

const GLYPHS: Record<Platform, string> = {
  SPOTIFY: "Sp",
  YOUTUBE: "YT",
  APPLE_MUSIC: "Am",
  DEEZER: "Dz",
  TIDAL: "Ti",
  AMAZON_MUSIC: "Az",
};

const SIZES = {
  xs: "size-5 text-[8px] rounded-md",
  sm: "size-6 text-[9px] rounded-md",
  md: "size-8 text-[11px] rounded-lg",
  lg: "size-11 text-sm rounded-xl",
} as const;

export function PlatformMark({ platform, size = "md", className }: { platform: Platform; size?: keyof typeof SIZES; className?: string }) {
  return (
    <span
      aria-hidden
      title={PLATFORM_INFO[platform].name}
      className={cn("inline-grid shrink-0 place-items-center font-semibold tracking-tight ring-1 ring-inset", TINTS[platform], SIZES[size], className)}
    >
      {GLYPHS[platform]}
    </span>
  );
}

export function PlatformLabel({ platform, size = "sm", className }: { platform: Platform; size?: keyof typeof SIZES; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <PlatformMark platform={platform} size={size} />
      <span>{PLATFORM_INFO[platform].name}</span>
    </span>
  );
}
