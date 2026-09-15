import { Check, TriangleAlert } from "lucide-react";
import type { Platform } from "@/domain/platform";
import { PLATFORM_INFO } from "@/domain/platform";
import { cn } from "@/lib/cn";
import { LogoMark } from "../brand/logo";
import { PlatformMark } from "../platform/platform-mark";

/** Illustrative only: fictional tracks, neutral platform marks. */
const TRACKS = [
  { title: "Midnight Drive", artist: "Neon Rivers", duration: "3:34", score: 100 },
  { title: "Paper Satellites", artist: "Aurora Vale", duration: "3:51", score: 97 },
  { title: "Afterglow Avenue", artist: "Mira Solen", duration: "3:25", score: 93 },
  { title: "Hollow Moon", artist: "The Velvet Static", duration: "4:22", score: 64 },
];

function Panel({ platform, side }: { platform: Platform; side: "source" | "target" }) {
  return (
    <div className="rounded-2xl border border-border bg-surface/90 p-4 text-left shadow-[0_20px_60px_-30px_rgba(0,0,0,0.35)] backdrop-blur">
      <div className="flex items-center gap-3">
        <PlatformMark platform={platform} />
        <div className="min-w-0">
          <p className="text-sm font-semibold">{PLATFORM_INFO[platform].name}</p>
          <p className="text-xs text-muted">Late Night Drive · 16 faixas</p>
        </div>
      </div>
      <ul className="mt-4 space-y-1.5">
        {TRACKS.map((track, index) => (
          <li
            key={track.title}
            className="flex animate-slide-up items-center gap-3 rounded-lg bg-surface-2/60 px-2.5 py-2"
            style={{ animationDelay: `${(side === "target" ? 400 : 100) + index * 90}ms` }}
          >
            <span className="grid size-7 shrink-0 place-items-center rounded-md bg-gradient-to-br from-accent/25 to-accent/5 text-[10px] font-semibold text-accent">
              {index + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">{track.title}</span>
              <span className="block truncate text-[11px] text-muted">{track.artist}</span>
            </span>
            {side === "source" ? (
              <span className="text-[11px] text-muted tabular-nums">{track.duration}</span>
            ) : track.score >= 75 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-1.5 py-0.5 text-[10px] font-medium text-success">
                <Check aria-hidden className="size-3" /> {track.score}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-1.5 py-0.5 text-[10px] font-medium text-warning">
                <TriangleAlert aria-hidden className="size-3" /> Revisar
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Connector({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "block animate-flow rounded-full bg-[repeating-linear-gradient(90deg,var(--accent)_0_6px,transparent_6px_12px)] bg-[length:48px_100%] opacity-70",
        className,
      )}
    />
  );
}

export function BridgeVisual({ className }: { className?: string }) {
  return (
    <figure className={cn("relative mx-auto max-w-4xl", className)} aria-label="Ilustração: uma playlist indo do Spotify, passando pelo PlaylistPort, até o YouTube Music">
      <div className="grid items-center gap-4 md:grid-cols-[1fr_auto_1fr] md:gap-2">
        <Panel platform="SPOTIFY" side="source" />
        <div className="flex items-center justify-center gap-2 py-1 md:flex-col md:py-0">
          <Connector className="h-0.5 w-10 rotate-90 md:w-12 md:rotate-0" />
          <div className="relative grid size-16 place-items-center rounded-2xl border border-border bg-surface shadow-lg">
            <span aria-hidden className="absolute inset-0 animate-pulse-soft rounded-2xl ring-4 ring-accent/15" />
            <LogoMark className="size-9" />
          </div>
          <Connector className="h-0.5 w-10 rotate-90 md:w-12 md:rotate-0" />
        </div>
        <Panel platform="YOUTUBE" side="target" />
      </div>
      <figcaption className="sr-only">Faixas fictícias de exemplo com pontuação de correspondência.</figcaption>
    </figure>
  );
}
