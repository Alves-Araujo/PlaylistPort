"use client";

import { ExternalLink, ListChecks, RotateCcw, X } from "lucide-react";
import { useState } from "react";
import { PLATFORM_INFO, platformName } from "@/domain/platform";
import { useApi } from "@/hooks/use-api";
import { useNow } from "@/hooks/use-now";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import type { MigrationDetailDto, MigrationJobDto } from "@/lib/api-types";
import { formatDateTime, formatNumber, pluralize } from "@/lib/format";
import { MigrationStatusBadge, isMigrationActive } from "../app/status-badges";
import { PlatformMark } from "../platform/platform-mark";
import { Button } from "../ui/button";
import { Card, CardContent } from "../ui/card";
import { Alert, Spinner } from "../ui/feedback";
import { Progress } from "../ui/progress";
import { MigrationReport } from "./migration-report";

function headline(job: MigrationJobDto, phase: "matching" | "adding" | null): string {
  switch (job.status) {
    case "QUEUED":
      return "Preparando migração…";
    case "RUNNING":
      return phase === "matching" ? "Procurando as músicas…" : phase === "adding" ? "Adicionando na ordem original…" : "Migrando playlist…";
    case "WAITING_QUOTA":
      return "Migração pausada";
    case "COMPLETED":
      return job.needsReview > 0 ? "Quase lá" : "Migração concluída";
    case "FAILED":
      return "A migração falhou";
    case "CANCELLED":
      return "Migração cancelada";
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

  const pendingCount = detail.items.filter((i) => i.status === "PENDING").length;
  const matchedCount = detail.items.filter((i) => i.status === "MATCHED").length;
  const phase = job.status !== "RUNNING" ? null : pendingCount > 0 ? "matching" : matchedCount > 0 ? "adding" : null;
  // Each track counts half once it has been looked up and fully once it is finished.
  const decided = detail.items.length > 0 ? detail.items.length - pendingCount : 0;
  const progressMax = Math.max(job.totalTracks, detail.items.length, 1) * 2;
  const progressValue = Math.min(decided + job.processedTracks, progressMax);
  const percent = Math.round((progressValue / progressMax) * 100);
  const staleQueue = job.status === "QUEUED" && now - new Date(job.createdAt).getTime() > 20_000;

  const act = async (path: "cancel" | "retry") => {
    setBusy(true);
    setActionError(null);
    try {
      await apiFetch(`/api/migrations/${job.id}/${path}`, { method: "POST" });
      setData(await apiFetch<MigrationDetailDto>(`/api/migrations/${job.id}`));
      setPollKey((k) => k + 1);
    } catch (caught) {
      setActionError(caught instanceof ApiClientError ? caught.message : "Algo deu errado.");
    } finally {
      setBusy(false);
    }
  };

  const onResolved = (next: MigrationDetailDto) => {
    setData(next);
    setPollKey((k) => k + 1);
  };

  const stats = [
    { label: "Processadas", value: job.processedTracks },
    { label: "Adicionadas com sucesso", value: job.addedTracks, tone: "text-success" },
    { label: "Correspondências alternativas", value: job.alternativeMatches, tone: "text-accent" },
    { label: "Precisam de revisão", value: job.needsReview, tone: job.needsReview ? "text-warning" : undefined },
    { label: "Não encontradas", value: job.notFound, tone: job.notFound ? "text-danger" : undefined },
    ...(job.alreadyPresent ? [{ label: "Já estavam na playlist", value: job.alreadyPresent }] : []),
    ...(job.failed ? [{ label: "Falharam", value: job.failed, tone: "text-danger" }] : []),
    ...(job.skipped ? [{ label: "Ignoradas", value: job.skipped }] : []),
  ];

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="space-y-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                {active && job.status !== "WAITING_QUOTA" && <Spinner className="text-accent" label="Em andamento" />}
                <h1 className="text-xl font-semibold tracking-tight sm:text-2xl" aria-live="polite">
                  {headline(job, phase)}
                </h1>
              </div>
              <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
                <PlatformMark platform={job.sourcePlatform} size="xs" /> {platformName(job.sourcePlatform)}
                <span aria-hidden>→</span>
                <PlatformMark platform={job.targetPlatform} size="xs" /> {platformName(job.targetPlatform)}
                <span aria-hidden>·</span> “{job.sourcePlaylistName}” <span aria-hidden>·</span> {pluralize(job.totalTracks, "faixa")}
              </p>
              {job.reviewMode === "AUTO_ACCEPT" && (
                <p className="text-xs text-muted">Divergências: a primeira opção é aceita automaticamente.</p>
              )}
            </div>
            <MigrationStatusBadge status={job.status} needsReview={job.needsReview} />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted">Progresso</span>
              <span className="font-medium tabular-nums">{percent}%</span>
            </div>
            <Progress
              value={progressValue}
              max={progressMax}
              label="Progresso da migração"
              tone={job.status === "COMPLETED" ? "success" : job.status === "WAITING_QUOTA" ? "warning" : "accent"}
              indeterminate={job.status === "QUEUED" && job.processedTracks === 0}
            />
            {phase === "adding" && (
              <p className="text-xs text-muted">
                As músicas entram uma a uma, com cerca de 1 segundo de intervalo, para que a ordem e a data de adição fiquem iguais às da playlist original.
              </p>
            )}
          </div>

          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {stats.map((stat) => (
              <div key={stat.label} className="rounded-xl bg-surface-2/60 px-3 py-2.5">
                <dt className="text-xs text-muted">{stat.label}</dt>
                <dd className={`mt-0.5 text-lg font-semibold tabular-nums ${stat.tone ?? ""}`}>{formatNumber(stat.value)}</dd>
              </div>
            ))}
          </dl>

          {job.status === "WAITING_QUOTA" && (
            <Alert tone="warning" title="Aguardando a renovação da cota diária da API">
              {job.errorMessage} {job.resumeAt && <>Retoma automaticamente por volta de {formatDateTime(job.resumeAt)}. Você pode fechar esta página.</>}
            </Alert>
          )}
          {job.status === "FAILED" && (
            <Alert tone="danger" title="A migração parou">
              {job.errorMessage}
            </Alert>
          )}
          {job.status === "QUEUED" && job.errorMessage && (
            <Alert tone="info" title="Tentando de novo em instantes">
              {job.errorMessage}
            </Alert>
          )}
          {staleQueue && !job.errorMessage && (
            <Alert tone="info" title="Aguardando o processo em segundo plano">
              Se demorar mais de um minuto, verifique se o worker está rodando (<code className="font-mono">npm run worker</code>).
            </Alert>
          )}
          {job.status === "COMPLETED" && job.needsReview > 0 && (
            <Alert tone="warning" title={`${pluralize(job.needsReview, "faixa precisa", "faixas precisam")} da sua decisão`}>
              Encontramos correspondências próximas, mas não tivemos certeza suficiente para adicioná-las automaticamente.
            </Alert>
          )}
          {actionError && <Alert tone="danger">{actionError}</Alert>}

          <div className="flex flex-wrap gap-2">
            {!reportOpen && (
              <Button onClick={() => setReportOpen(true)}>
                <ListChecks /> Ver relatório
              </Button>
            )}
            {job.targetPlaylistUrl && (
              <a href={job.targetPlaylistUrl} target="_blank" rel="noreferrer" className="inline-flex">
                <Button variant="outline" tabIndex={-1}>
                  <ExternalLink /> Abrir no {PLATFORM_INFO[job.targetPlatform].name}
                </Button>
              </a>
            )}
            {active && (
              <Button variant="ghost" onClick={() => act("cancel")} disabled={busy}>
                <X /> Cancelar
              </Button>
            )}
            {(job.status === "FAILED" || job.status === "CANCELLED") && (
              <Button variant="outline" onClick={() => act("retry")} disabled={busy}>
                <RotateCcw /> Tentar novamente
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
