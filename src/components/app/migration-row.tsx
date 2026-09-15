import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { platformName } from "@/domain/platform";
import type { MigrationJobDto } from "@/lib/api-types";
import { pluralize } from "@/lib/format";
import { PlatformMark } from "../platform/platform-mark";
import { Progress } from "../ui/progress";
import { MigrationStatusBadge, isMigrationActive } from "./status-badges";

export function MigrationRow({ job }: { job: MigrationJobDto }) {
  const active = isMigrationActive(job.status);
  const added = job.addedTracks + job.alternativeMatches;
  return (
    <Link href={`/migrations/${job.id}`} className="group flex items-center gap-3 rounded-xl px-3 py-3 transition-colors hover:bg-surface-2/70 sm:gap-4">
      <span className="flex shrink-0 items-center -space-x-1.5">
        <PlatformMark platform={job.sourcePlatform} size="sm" className="ring-2 ring-surface" />
        <PlatformMark platform={job.targetPlatform} size="sm" className="ring-2 ring-surface" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{job.sourcePlaylistName}</span>
        <span className="block truncate text-xs text-muted">
          {platformName(job.sourcePlatform)} → {platformName(job.targetPlatform)} · {pluralize(job.totalTracks, "faixa")}
          {!active && ` · ${pluralize(added, "adicionada")}`}
        </span>
        {active && job.totalTracks > 0 && (
          <Progress value={job.processedTracks} max={job.totalTracks} label="Progresso da migração" className="mt-2 h-1" />
        )}
      </span>
      <MigrationStatusBadge status={job.status} needsReview={job.needsReview} />
      <ChevronRight aria-hidden className="hidden size-4 text-muted transition-transform group-hover:translate-x-0.5 sm:block" />
    </Link>
  );
}
