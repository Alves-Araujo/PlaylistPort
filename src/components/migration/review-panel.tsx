"use client";

import { ExternalLink, Link2 } from "lucide-react";
import { useState } from "react";
import { formatDuration } from "@/domain/music";
import { PLATFORM_INFO, type Platform } from "@/domain/platform";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import type { MigrationDetailDto, MigrationItemDto } from "@/lib/api-types";
import { cn } from "@/lib/cn";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { FieldError, Input, Label } from "../ui/form";
import { ScoreBadge, versionDiffLabel } from "./track-status";

interface ReviewPanelProps {
  jobId: string;
  item: MigrationItemDto;
  targetPlatform: Platform;
  onResolved: (detail: MigrationDetailDto) => void;
}

export function ReviewPanel({ jobId, item, targetPlatform, onResolved }: ReviewPanelProps) {
  const [choice, setChoice] = useState<string | null>(item.candidates.find((c) => c.score >= 50)?.track.externalId ?? null);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const targetName = PLATFORM_INFO[targetPlatform].name;

  const submit = async (body: Record<string, string>) => {
    setBusy(true);
    setError(null);
    try {
      onResolved(await apiFetch<MigrationDetailDto>(`/api/migrations/${jobId}/items/${item.id}`, { method: "PATCH", json: body }));
    } catch (caught) {
      setError(caught instanceof ApiClientError ? caught.message : "Não foi possível salvar sua escolha.");
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 space-y-4 rounded-xl border border-border bg-surface-2/40 p-4">
      <div className="text-sm">
        <p className="font-medium">
          {item.source.title} <span className="font-normal text-muted">— {item.source.artists.join(", ")}</span>
        </p>
        <p className="text-xs text-muted">
          Original: {item.source.album ? `${item.source.album} · ` : ""}
          {formatDuration(item.source.durationMs)}
        </p>
      </div>

      {item.candidates.length > 0 ? (
        <fieldset className="space-y-2">
          <legend className="mb-2 text-xs font-medium tracking-wide text-muted uppercase">Possíveis correspondências no {targetName}</legend>
          {item.candidates.map((candidate) => {
            const id = candidate.track.externalId;
            return (
              <label
                key={id}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-lg border bg-surface p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40",
                  choice === id ? "border-accent" : "border-border hover:border-border-strong",
                )}
              >
                <input type="radio" name={`candidate-${item.id}`} checked={choice === id} onChange={() => setChoice(id)} className="mt-1 accent-[var(--accent)]" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{candidate.track.title}</span>
                  <span className="block truncate text-xs text-muted">
                    {candidate.track.artists.join(", ") || "Artista desconhecido"} · {formatDuration(candidate.track.durationMs)}
                  </span>
                  {candidate.versionDiff.length > 0 && (
                    <span className="mt-1.5 flex flex-wrap gap-1">
                      {candidate.versionDiff.map((diff) => (
                        <Badge key={diff} tone="warning">
                          {versionDiffLabel(diff)}
                        </Badge>
                      ))}
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <ScoreBadge score={candidate.score} />
                  {candidate.track.url && (
                    <a href={candidate.track.url} target="_blank" rel="noreferrer" className="text-muted hover:text-foreground" aria-label={`Abrir ${candidate.track.title} no ${targetName}`}>
                      <ExternalLink aria-hidden className="size-3.5" />
                    </a>
                  )}
                </span>
              </label>
            );
          })}
        </fieldset>
      ) : (
        <p className="text-sm text-muted">Nenhuma candidata foi encontrada no {targetName}.</p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => choice && submit({ action: "confirm", candidateId: choice })} disabled={!choice || busy}>
          Confirmar
        </Button>
        <Button size="sm" variant="outline" onClick={() => submit({ action: "skip" })} disabled={busy}>
          Pular
        </Button>
      </div>

      <form
        className="space-y-1.5 border-t border-border pt-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (link.trim()) void submit({ action: "link", url: link.trim() });
        }}
      >
        <Label htmlFor={`link-${item.id}`} className="flex items-center gap-1.5 text-xs text-muted">
          <Link2 aria-hidden className="size-3.5" /> Ou cole um link do {targetName}
        </Label>
        <div className="flex gap-2">
          <Input
            id={`link-${item.id}`}
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder={targetPlatform === "SPOTIFY" ? "https://open.spotify.com/track/…" : "https://music.youtube.com/watch?v=…"}
          />
          <Button type="submit" size="md" variant="secondary" disabled={!link.trim() || busy}>
            Usar link
          </Button>
        </div>
      </form>
      {error && <FieldError>{error}</FieldError>}
    </div>
  );
}
