"use client";

import { ExternalLink, ListChecks, RotateCcw, X } from "lucide-react";
import { useState } from "react";
import { PLATFORM_INFO, platformName } from "@/domain/platform";
import { useApi } from "@/hooks/use-api";
import { useNow } from "@/hooks/use-now";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import type { MigrationDetailDto, MigrationJobDto } from "@/lib/api-types";
import { formatDateTime, pluralize } from "@/lib/format";
import { MigrationStatusBadge, isMigrationActive } from "../app/status-badges";
import { PlatformMark } from "../platform/platform-mark";
import { Button } from "../ui/button";
import { Card, CardContent } from "../ui/card";
import { Alert, Spinner } from "../ui/feedback";
import { Progress } from "../ui/progress";
import { MigrationReport } from "./migration-report";

function headline(job: MigrationJobDto): string {
  switch (job.status) {
    case "QUEUED":
      return "Preparing migration…";
    case "RUNNING":
      return "Migrating playlist…";
    case "WAITING_QUOTA":
      return "Migration paused";
    case "COMPLETED":
      return job.needsReview > 0 ? "Almost done" : "Migration completed";
    case "FAILED":
      return "Migration failed";
    case "CANCELLED":
      return "Migration cancelled";
  }
}

function pollInterval(detail: MigrationDetailDto | undefined): number | null {
  if (!detail) return 2000;
  if (detail.job.status === "QUEUED" || detail.job.status === "RUNNING") return 1500;
  if (detail.job.status === "WAITING_QUOTA") return 30_000;
  return null;
}

export function MigrationMonitor({ initial }: { initial: MigrationDetailDto }) {
  const [reportOpen, setReportOpen] = useState(initial.job.status !== "COMPLETED" || initial.job.needsReview > 0);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Bumped after user actions that re-activate the job, so stopped polling starts again.
  const [pollKey, setPollKey] = useState(0);
  const { data, setData } = useApi<MigrationDetailDto>(`/api/migrations/${initial.job.id}`, {
    initialData: initial,
    refreshInterval: pollInterval,
    restartKey: pollKey,
  });
  const detail = data ?? initial;
  const { job } = detail;
  const active = isMigrationActive(job.status);
  const now = useNow(5_000);

  const percent = job.totalTracks > 0 ? Math.round((job.processedTracks / job.totalTracks) * 100) : 0;
  const staleQueue = job.status === "QUEUED" && now - new Date(job.createdAt).getTime() > 20_000;

  const act = async (path: "cancel" | "retry") => {
    setBusy(true);
    setActionError(null);
    try {
      await apiFetch(`/api/migrations/${job.id}/${path}`, { method: "POST" });
      setData(await apiFetch<MigrationDetailDto>(`/api/migrations/${job.id}`));
      setPollKey((k) => k + 1);
    } catch (caught) {
      setActionError(caught instanceof ApiClientError ? caught.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const onResolved = (next: MigrationDetailDto) => {
    setData(next);
    setPollKey((k) => k + 1);
  };

  const stats = [
    { label: "Processed", value: job.processedTracks },
    { label: "Successfully added", value: job.addedTracks, tone: "text-success" },
    { label: "Alternative matches", value: job.alternativeMatches, tone: "text-accent" },
    { label: "Needs review", value: job.needsReview, tone: job.needsReview ? "text-warning" : undefined },
    { label: "Not found", value: job.notFound, tone: job.notFound ? "text-danger" : undefined },
    ...(job.alreadyPresent ? [{ label: "Already in playlist", value: job.alreadyPresent }] : []),
    ...(job.failed ? [{ label: "Failed", value: job.failed, tone: "text-danger" }] : []),
    ...(job.skipped ? [{ label: "Skipped", value: job.skipped }] : []),
  ];

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="space-y-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                {active && job.status !== "WAITING_QUOTA" && <Spinner className="text-accent" label="In progress" />}
                <h1 className="text-xl font-semibold tracking-tight sm:text-2xl" aria-live="polite">
                  {headline(job)}
                </h1>
              </div>
              <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
                <PlatformMark platform={job.sourcePlatform} size="xs" /> {platformName(job.sourcePlatform)}
                <span aria-hidden>→</span>
                <PlatformMark platform={job.targetPlatform} size="xs" /> {platformName(job.targetPlatform)}
                <span aria-hidden>·</span> “{job.sourcePlaylistName}” <span aria-hidden>·</span> {pluralize(job.totalTracks, "track")}
              </p>
            </div>
            <MigrationStatusBadge status={job.status} needsReview={job.needsReview} />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted">Progress</span>
              <span className="font-medium tabular-nums">{percent}%</span>
            </div>
            <Progress
              value={job.processedTracks}
              max={Math.max(job.totalTracks, 1)}
              label="Migration progress"
              tone={job.status === "COMPLETED" ? "success" : job.status === "WAITING_QUOTA" ? "warning" : "accent"}
              indeterminate={job.status === "QUEUED" && job.processedTracks === 0}
            />
          </div>

          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {stats.map((stat) => (
              <div key={stat.label} className="rounded-xl bg-surface-2/60 px-3 py-2.5">
                <dt className="text-xs text-muted">{stat.label}</dt>
                <dd className={`mt-0.5 text-lg font-semibold tabular-nums ${stat.tone ?? ""}`}>{stat.value.toLocaleString("en-US")}</dd>
              </div>
            ))}
          </dl>

          {job.status === "WAITING_QUOTA" && (
            <Alert tone="warning" title="Waiting for the daily API quota to reset">
              {job.errorMessage} {job.resumeAt && <>Resumes automatically around {formatDateTime(job.resumeAt)}. You can close this page.</>}
            </Alert>
          )}
          {job.status === "FAILED" && <Alert tone="danger" title="The migration stopped">{job.errorMessage}</Alert>}
          {job.status === "QUEUED" && job.errorMessage && (
            <Alert tone="info" title="Retrying shortly">
              {job.errorMessage}
            </Alert>
          )}
          {staleQueue && !job.errorMessage && (
            <Alert tone="info" title="Waiting for the background worker">
              If this takes more than a minute, make sure the worker is running (<code className="font-mono">npm run worker</code>).
            </Alert>
          )}
          {job.status === "COMPLETED" && job.needsReview > 0 && (
            <Alert tone="warning" title={`${pluralize(job.needsReview, "track")} need your decision`}>
              We found close matches but weren&apos;t sure enough to add them automatically.
            </Alert>
          )}
          {actionError && <Alert tone="danger">{actionError}</Alert>}

          <div className="flex flex-wrap gap-2">
            {!reportOpen && (
              <Button onClick={() => setReportOpen(true)}>
                <ListChecks /> View Report
              </Button>
            )}
            {job.targetPlaylistUrl && (
              <a href={job.targetPlaylistUrl} target="_blank" rel="noreferrer" className="inline-flex">
                <Button variant="outline" tabIndex={-1}>
                  <ExternalLink /> Open in {PLATFORM_INFO[job.targetPlatform].name}
                </Button>
              </a>
            )}
            {active && (
              <Button variant="ghost" onClick={() => act("cancel")} disabled={busy}>
                <X /> Cancel
              </Button>
            )}
            {(job.status === "FAILED" || job.status === "CANCELLED") && (
              <Button variant="outline" onClick={() => act("retry")} disabled={busy}>
                <RotateCcw /> Retry
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {reportOpen && (
        <MigrationReport
          detail={detail}
          targetPlatform={job.targetPlatform}
          onResolved={onResolved}
          initialFilter={job.status === "COMPLETED" && job.needsReview > 0 ? "review" : "all"}
        />
      )}
    </div>
  );
}
