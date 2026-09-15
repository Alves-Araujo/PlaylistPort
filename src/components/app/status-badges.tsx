import type { MigrationStatusDto, SyncStatusDto } from "@/lib/api-types";
import { Badge, type BadgeTone } from "../ui/badge";

const MIGRATION: Record<MigrationStatusDto, { label: string; tone: BadgeTone }> = {
  QUEUED: { label: "Queued", tone: "neutral" },
  RUNNING: { label: "In progress", tone: "accent" },
  WAITING_QUOTA: { label: "Paused · quota", tone: "warning" },
  COMPLETED: { label: "Completed", tone: "success" },
  FAILED: { label: "Failed", tone: "danger" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

export function MigrationStatusBadge({ status, needsReview = 0 }: { status: MigrationStatusDto; needsReview?: number }) {
  if (status === "COMPLETED" && needsReview > 0) {
    return (
      <Badge tone="warning" dot>
        Needs review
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
  ACTIVE: { label: "Active", tone: "success" },
  PAUSED: { label: "Paused", tone: "neutral" },
  ERROR: { label: "Needs attention", tone: "danger" },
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
