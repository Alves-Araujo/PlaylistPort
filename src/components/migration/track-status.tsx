import { CircleAlert, CircleCheck, CircleDashed, CircleX, LoaderCircle, SkipForward, TriangleAlert } from "lucide-react";
import type { MatchConfidenceDto, MigrationItemStatusDto } from "@/lib/api-types";
import { cn } from "@/lib/cn";
import { Badge, type BadgeTone } from "../ui/badge";

const STATUS: Record<MigrationItemStatusDto, { label: string; icon: typeof CircleCheck; className: string }> = {
  PENDING: { label: "Waiting", icon: CircleDashed, className: "text-muted" },
  MATCHED: { label: "Adding", icon: LoaderCircle, className: "text-accent animate-spin" },
  ADDED: { label: "Added", icon: CircleCheck, className: "text-success" },
  ALREADY_PRESENT: { label: "Already in playlist", icon: CircleCheck, className: "text-muted" },
  NEEDS_REVIEW: { label: "Needs review", icon: TriangleAlert, className: "text-warning" },
  NOT_FOUND: { label: "Not found", icon: CircleX, className: "text-danger" },
  SKIPPED: { label: "Skipped", icon: SkipForward, className: "text-muted" },
  FAILED: { label: "Failed", icon: CircleAlert, className: "text-danger" },
};

export function TrackStatusIcon({ status }: { status: MigrationItemStatusDto }) {
  const { label, icon: Icon, className } = STATUS[status];
  return <Icon role="img" aria-label={label} className={cn("size-[18px] shrink-0", className)} />;
}

export function trackStatusLabel(status: MigrationItemStatusDto): string {
  return STATUS[status].label;
}

const CONFIDENCE_TONE: Record<MatchConfidenceDto, BadgeTone> = {
  HIGH: "success",
  PROBABLE: "accent",
  UNCERTAIN: "warning",
  LOW: "neutral",
};

export function ScoreBadge({ score }: { score: number }) {
  const confidence: MatchConfidenceDto = score >= 90 ? "HIGH" : score >= 75 ? "PROBABLE" : score >= 50 ? "UNCERTAIN" : "LOW";
  return (
    <Badge tone={CONFIDENCE_TONE[confidence]} className="tabular-nums" title="Match score (0–100)">
      {score}
    </Badge>
  );
}

const VERSION_LABELS: Record<string, string> = {
  live: "Live",
  remix: "Remix",
  acoustic: "Acoustic",
  instrumental: "Instrumental",
  karaoke: "Karaoke",
  cover: "Cover",
  sped_up: "Sped up",
  slowed: "Slowed",
  nightcore: "Nightcore",
  "8d": "8D audio",
  demo: "Demo",
  remaster: "Remaster",
  radio_edit: "Radio edit",
  extended: "Extended",
};

/** "+live" → "Live version"; "-acoustic" → "Not acoustic". */
export function versionDiffLabel(diff: string): string {
  const tag = VERSION_LABELS[diff.slice(1)] ?? diff.slice(1);
  return diff.startsWith("+") ? `${tag} version` : `Not ${tag.toLowerCase()}`;
}
