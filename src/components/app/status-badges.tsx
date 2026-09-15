import type { MigrationStatusDto, SyncStatusDto } from "@/lib/api-types";
import { Badge, type BadgeTone } from "../ui/badge";

const MIGRATION: Record<MigrationStatusDto, { label: string; tone: BadgeTone }> = {
  QUEUED: { label: "Na fila", tone: "neutral" },
  RUNNING: { label: "Em andamento", tone: "accent" },
  WAITING_QUOTA: { label: "Pausada · cota", tone: "warning" },
  COMPLETED: { label: "Concluída", tone: "success" },
  FAILED: { label: "Falhou", tone: "danger" },
  CANCELLED: { label: "Cancelada", tone: "neutral" },
};

export function MigrationStatusBadge({ status, needsReview = 0 }: { status: MigrationStatusDto; needsReview?: number }) {
  if (status === "COMPLETED" && needsReview > 0) {
    return (
      <Badge tone="warning" dot>
        Precisa de revisão
      </Badge>
    );
  }
  const { label, tone } = MIGRATION[status];
  return (
    <Badge tone={tone} dot>
      {label}
    </Badge>
  );
}

const SYNC: Record<SyncStatusDto, { label: string; tone: BadgeTone }> = {
  ACTIVE: { label: "Ativa", tone: "success" },
  PAUSED: { label: "Pausada", tone: "neutral" },
  ERROR: { label: "Requer atenção", tone: "danger" },
};

export function SyncStatusBadge({ status }: { status: SyncStatusDto }) {
  const { label, tone } = SYNC[status];
  return (
    <Badge tone={tone} dot>
      {label}
    </Badge>
  );
}

export function isMigrationActive(status: MigrationStatusDto): boolean {
  return status === "QUEUED" || status === "RUNNING" || status === "WAITING_QUOTA";
}
