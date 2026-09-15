"use client";

import { ArrowRightLeft, ExternalLink, ListMusic, Lock, RefreshCw } from "lucide-react";
import { useState } from "react";
import { PLATFORM_INFO, type Platform } from "@/domain/platform";
import { useApi } from "@/hooks/use-api";
import type { PlaylistListDto } from "@/lib/api-types";
import { cn } from "@/lib/cn";
import { pluralize } from "@/lib/format";
import { PlatformMark } from "../platform/platform-mark";
import { Badge } from "../ui/badge";
import { Button, ButtonLink } from "../ui/button";
import { Alert, EmptyState } from "../ui/feedback";
import { Skeleton } from "../ui/skeleton";
import { PlaylistCover } from "./playlist-cover";

export function PlaylistBrowser({ platforms }: { platforms: Platform[] }) {
  const [active, setActive] = useState<Platform>(platforms[0]!);
  const { data, error, loading, reload } = useApi<PlaylistListDto>(`/api/playlists?platform=${active}`);

  return (
    <div className="space-y-6">
      <div role="tablist" aria-label="Plataforma" className="inline-flex rounded-xl border border-border bg-surface-2 p-1">
        {platforms.map((platform) => (
          <button
            key={platform}
            type="button"
            role="tab"
            aria-selected={active === platform}
            onClick={() => setActive(platform)}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
              active === platform ? "bg-surface text-foreground shadow-xs" : "text-muted hover:text-foreground",
            )}
          >
            <PlatformMark platform={platform} size="xs" />
            {PLATFORM_INFO[platform].name}
          </button>
        ))}
      </div>

      <div role="tabpanel" aria-busy={loading}>
        {loading && (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-40 rounded-2xl" />
            ))}
          </div>
        )}
        {error && (
          <Alert tone="danger" title="Não foi possível carregar as playlists" action={<Button size="sm" variant="outline" onClick={() => void reload()}>Tentar novamente</Button>}>
            {error.message}
          </Alert>
        )}
        {data && data.stale && (
          <Alert tone="warning" title="Mostrando playlists salvas" className="mb-4">
            {data.notice}
          </Alert>
        )}
        {data && data.playlists.length === 0 && (
          <EmptyState icon={ListMusic} title="Nenhuma playlist ainda" description={`As playlists que você criar no ${PLATFORM_INFO[active].name} aparecerão aqui.`} />
        )}
        {data && data.playlists.length > 0 && (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {data.playlists.map((playlist) => (
              <li key={playlist.externalId} className="flex flex-col rounded-2xl border border-border bg-surface p-4 shadow-xs">
                <div className="flex gap-3">
                  <PlaylistCover name={playlist.name} src={playlist.imageUrl} className="size-16" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{playlist.name}</p>
                    <p className="text-sm text-muted">{pluralize(playlist.trackCount, "faixa")}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {playlist.visibility !== "PUBLIC" && <Badge>{playlist.visibility === "UNLISTED" ? "Não listada" : "Privada"}</Badge>}
                      {!playlist.isOwner && <Badge>de {playlist.ownerName}</Badge>}
                    </div>
                  </div>
                </div>
                {playlist.description && <p className="mt-3 line-clamp-2 text-sm text-muted">{playlist.description}</p>}
                <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
                  {playlist.canReadItems ? (
                    <>
                      <ButtonLink href={`/migrate?source=${active}&playlist=${encodeURIComponent(playlist.externalId)}`} size="sm">
                        <ArrowRightLeft /> Migrar
                      </ButtonLink>
                      {playlist.canEdit && (
                        <ButtonLink href={`/syncs/new?platformA=${active}&playlistA=${encodeURIComponent(playlist.externalId)}`} size="sm" variant="outline">
                          <RefreshCw /> Sincronizar
                        </ButtonLink>
                      )}
                    </>
                  ) : (
                    <span className="flex items-center gap-1.5 text-xs text-muted">
                      <Lock aria-hidden className="size-3.5" /> Faixas não legíveis (playlist de outra pessoa)
                    </span>
                  )}
                  {playlist.url && (
                    <a href={playlist.url} target="_blank" rel="noreferrer" className="ml-auto text-muted hover:text-foreground" aria-label={`Abrir ${playlist.name} no ${PLATFORM_INFO[active].name}`}>
                      <ExternalLink aria-hidden className="size-4" />
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
