import { ArrowDown, Check, Clock, Gauge, ShieldCheck, TriangleAlert } from "lucide-react";
import { PlatformMark } from "../platform/platform-mark";
import { Section, SectionHeading } from "./section";

function Bullet({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-3 text-sm text-muted">
      <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-accent" />
      <span>{children}</span>
    </li>
  );
}

export function MigrationSection() {
  const rows = [
    { label: "Midnight Drive — Neon Rivers", state: "done" },
    { label: "Glass Horizon — Neon Rivers", state: "done" },
    { label: "Tidal Memory — Echo Parade", state: "missing" },
    { label: "Northern Wires — Coastal Echo", state: "working" },
  ] as const;
  return (
    <Section id="migration">
      <div className="grid items-center gap-12 lg:grid-cols-2">
        <div>
          <SectionHeading
            align="left"
            eyebrow="Playlist migration"
            title="Hundreds of tracks. One click."
            description="Pick a playlist, choose a destination and start. Close the tab if you like — the migration keeps running."
          />
          <ul className="mt-8 space-y-3">
            <Bullet>Live progress for every track, with a clear report at the end.</Bullet>
            <Bullet>One missing song never stops the rest of the playlist.</Bullet>
            <Bullet>Respects each platform&apos;s API limits and resumes automatically when quotas reset.</Bullet>
          </ul>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs sm:p-6">
          <div className="flex items-center justify-between text-sm">
            <p className="font-medium">Migrating playlist…</p>
            <p className="text-muted tabular-nums">78%</p>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full w-[78%] rounded-full bg-accent" />
          </div>
          <ul className="mt-5 space-y-2 text-sm">
            {rows.map((row) => (
              <li key={row.label} className="flex items-center gap-3 rounded-lg bg-surface-2/50 px-3 py-2">
                {row.state === "done" && <Check aria-hidden className="size-4 text-success" />}
                {row.state === "missing" && <TriangleAlert aria-hidden className="size-4 text-warning" />}
                {row.state === "working" && <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-border border-t-accent" />}
                <span className="truncate">{row.label}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Section>
  );
}

export function SyncSection() {
  return (
    <Section id="sync" className="bg-surface-2/40">
      <div className="grid items-center gap-12 lg:grid-cols-2">
        <div className="order-2 rounded-2xl border border-border bg-surface p-6 shadow-xs lg:order-1">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-sm">
            <div className="rounded-xl border border-border p-3">
              <PlatformMark platform="SPOTIFY" size="sm" />
              <p className="mt-2 font-medium">+ Signal Fire</p>
              <p className="text-xs text-muted">Added by you</p>
            </div>
            <Clock aria-hidden className="size-4 text-muted" />
            <div className="rounded-xl border border-accent/40 bg-accent-soft/50 p-3">
              <PlatformMark platform="YOUTUBE" size="sm" />
              <p className="mt-2 font-medium">+ Signal Fire</p>
              <p className="text-xs text-muted">Added by TuneBridge</p>
            </div>
          </div>
          <div className="my-4 flex justify-center text-muted">
            <ArrowDown aria-hidden className="size-4" />
          </div>
          <div className="rounded-xl bg-surface-2/60 px-4 py-3 text-sm">
            <p className="font-medium">Next check</p>
            <p className="text-muted">No loop: TuneBridge knows the YouTube copy came from itself, so it is never sent back.</p>
          </div>
        </div>
        <div className="order-1 lg:order-2">
          <SectionHeading
            align="left"
            eyebrow="Automatic sync"
            title="Change it once. See it everywhere."
            description="Link two playlists and TuneBridge carries additions and removals across, in both directions."
          />
          <ul className="mt-8 space-y-3">
            <Bullet>Checks for changes on a schedule you control — no aggressive polling.</Bullet>
            <Bullet>Idempotent by design: repeated checks never create duplicates.</Bullet>
            <Bullet>Pause, resume or delete a sync at any time.</Bullet>
          </ul>
        </div>
      </div>
    </Section>
  );
}

const BANDS = [
  { range: "90–100", label: "Very reliable", tone: "bg-success", width: "w-full" },
  { range: "75–89", label: "Probable", tone: "bg-accent", width: "w-[85%]" },
  { range: "50–74", label: "Uncertain — you decide", tone: "bg-warning", width: "w-[62%]" },
  { range: "< 50", label: "Never picked automatically", tone: "bg-border-strong", width: "w-[35%]" },
];

export function MatchingSection() {
  return (
    <Section id="matching">
      <SectionHeading
        eyebrow="Smart matching"
        title="The right song. Not just the right title."
        description="Every candidate is scored using recording codes (ISRC) when available, title, artist, album and duration — and live versions, remixes and covers are told apart."
      />
      <div className="mx-auto mt-14 grid max-w-4xl gap-4 md:grid-cols-[1.4fr_1fr]">
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
          <p className="text-sm font-medium">Match confidence</p>
          <ul className="mt-5 space-y-4">
            {BANDS.map((band) => (
              <li key={band.range}>
                <div className="flex items-center justify-between text-sm">
                  <span className="font-mono text-xs text-muted">{band.range}</span>
                  <span>{band.label}</span>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-surface-2">
                  <div className={`h-full rounded-full ${band.tone} ${band.width}`} />
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="grid gap-4">
          <div className="rounded-2xl border border-border bg-surface p-5">
            <Gauge aria-hidden className="size-5 text-accent" />
            <p className="mt-3 font-medium">Deterministic first</p>
            <p className="mt-1 text-sm text-muted">Transparent scoring you can inspect for every track.</p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-5">
            <ShieldCheck aria-hidden className="size-5 text-accent" />
            <p className="mt-3 font-medium">AI only when allowed</p>
            <p className="mt-1 text-sm text-muted">Optional tie-breaking, never used where a platform&apos;s terms forbid it.</p>
          </div>
        </div>
      </div>
    </Section>
  );
}
