import { ArrowLeft, ArrowLeftRight, ArrowRight } from "lucide-react";
import { platformName } from "@/domain/platform";
import type { SyncDirectionDto, SyncSummaryDto } from "@/lib/api-types";
import { formatInterval } from "@/lib/format";
import { PlatformMark } from "../platform/platform-mark";
import { ButtonLink } from "../ui/button";
import { Card } from "../ui/card";
import { RelativeTime } from "./relative-time";
import { SyncStatusBadge } from "./status-badges";

export function DirectionIcon({ direction, className = "size-3.5" }: { direction: SyncDirectionDto; className?: string }) {
  if (direction === "A_TO_B") return <ArrowRight aria-label="sentido único" className={className} />;
  if (direction === "B_TO_A") return <ArrowLeft aria-label="sentido único" className={className} />;
  return <ArrowLeftRight aria-label="duas vias" className={className} />;
}

export function SyncCard({ sync }: { sync: SyncSummaryDto }) {
  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{sync.name}</p>
          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm text-muted">
            <PlatformMark platform={sync.platformA} size="xs" />
            {platformName(sync.platformA)}
            <DirectionIcon direction={sync.direction} />
            <PlatformMark platform={sync.platformB} size="xs" />
            {platformName(sync.platformB)}
          </p>
        </div>
        <SyncStatusBadge status={sync.status} />
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted">Última sincronização</dt>
          <dd className="mt-0.5 font-medium">
            <RelativeTime date={sync.lastSyncedAt} fallback="Ainda não" />
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Faixas sincronizadas</dt>
          <dd className="mt-0.5 font-medium tabular-nums">{sync.linkedTracks}</dd>
        </div>
      </dl>
      {sync.lastError && <p className="mt-3 line-clamp-2 text-xs text-danger">{sync.lastError}</p>}
      <div className="mt-5 flex items-center justify-between gap-3 border-t border-border pt-4">
        <span className="text-xs text-muted">{formatInterval(sync.intervalMinutes)}</span>
        <ButtonLink href={`/syncs/${sync.id}`} variant="outline" size="sm">
          Gerenciar
        </ButtonLink>
      </div>
    </Card>
  );
}
