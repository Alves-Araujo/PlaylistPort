import { CircleAlert, CircleCheck, CircleDashed, CircleX, LoaderCircle, SkipForward, TriangleAlert } from "lucide-react";
import type { MatchConfidenceDto, MigrationItemStatusDto } from "@/lib/api-types";
import { cn } from "@/lib/cn";
import { Badge, type BadgeTone } from "../ui/badge";

const STATUS: Record<MigrationItemStatusDto, { label: string; icon: typeof CircleCheck; className: string }> = {
  PENDING: { label: "Aguardando", icon: CircleDashed, className: "text-muted" },
  MATCHED: { label: "Adicionando", icon: LoaderCircle, className: "text-accent animate-spin" },
  ADDED: { label: "Adicionada", icon: CircleCheck, className: "text-success" },
  ALREADY_PRESENT: { label: "Já estava na playlist", icon: CircleCheck, className: "text-muted" },
  NEEDS_REVIEW: { label: "Precisa de revisão", icon: TriangleAlert, className: "text-warning" },
  NOT_FOUND: { label: "Não encontrada", icon: CircleX, className: "text-danger" },
  SKIPPED: { label: "Ignorada", icon: SkipForward, className: "text-muted" },
  FAILED: { label: "Falhou", icon: CircleAlert, className: "text-danger" },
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
    <Badge tone={CONFIDENCE_TONE[confidence]} className="tabular-nums" title="Pontuação da correspondência (0–100)">
      {score}
    </Badge>
  );
}

const VERSION_LABELS: Record<string, string> = {
  live: "ao vivo",
  remix: "remix",
  acoustic: "acústica",
  instrumental: "instrumental",
  karaoke: "karaokê",
  cover: "cover",
  sped_up: "acelerada",
  slowed: "desacelerada",
  nightcore: "nightcore",
  "8d": "em áudio 8D",
  demo: "demo",
  remaster: "remasterizada",
  radio_edit: "para rádio",
  extended: "estendida",
};

/** "+live" → "Versão ao vivo"; "-acoustic" → "Não é a versão acústica". */
export function versionDiffLabel(diff: string): string {
  const tag = VERSION_LABELS[diff.slice(1)] ?? diff.slice(1);
  return diff.startsWith("+") ? `Versão ${tag}` : `Não é a versão ${tag}`;
}
