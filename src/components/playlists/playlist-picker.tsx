"use client";

import { ListMusic, Lock, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Platform } from "@/domain/platform";
import { useApi } from "@/hooks/use-api";
import type { PlaylistDto, PlaylistListDto } from "@/lib/api-types";
import { cn } from "@/lib/cn";
import { pluralize } from "@/lib/format";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Alert, EmptyState } from "../ui/feedback";
import { Input } from "../ui/form";
import { Skeleton } from "../ui/skeleton";
import { PlaylistCover } from "./playlist-cover";

export interface PlaylistAvailability {
  disabled: boolean;
  reason?: string;
}

interface PlaylistPickerProps {
  platform: Platform;
  name: string;
  value: string | null;
  onChange: (playlist: PlaylistDto) => void;
  availability?: (playlist: PlaylistDto) => PlaylistAvailability;
}

export function PlaylistPicker({ platform, name, value, onChange, availability }: PlaylistPickerProps) {
  const { data, error, loading, reload } = useApi<PlaylistListDto>(`/api/playlists?platform=${platform}`);
  const [query, setQuery] = useState("");

  const playlists = useMemo(() => {
    const all = data?.playlists ?? [];
    const q = query.trim().toLowerCase();
    return q ? all.filter((p) => p.name.toLowerCase().includes(q)) : all;
  }, [data, query]);

  // Resolve a preselected id (e.g. from a query string) into a full playlist object.
  useEffect(() => {
    if (!value || !data) return;
    const match = data.playlists.find((p) => p.externalId === value);
    if (match && !availability?.(match).disabled) onChange(match);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when data arrives
  }, [data]);

  if (loading) {
    return (
      <div className="grid gap-3 sm:grid-cols-2" aria-busy>
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-[88px] rounded-xl" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <Alert tone="danger" title="Couldn't load playlists" action={<Button size="sm" variant="outline" onClick={() => void reload()}>Try again</Button>}>
        {error.message}
      </Alert>
    );
  }

  if ((data?.playlists.length ?? 0) === 0) {
    return <EmptyState icon={ListMusic} title="No playlists found" description="Create a playlist on the platform and it will show up here." />;
  }

  return (
    <div className="space-y-4">
      {data?.stale && (
        <Alert tone="warning" title="Showing saved playlists">
          {data.notice}
        </Alert>
      )}
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
        <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search playlists" aria-label="Search playlists" className="pl-9" />
      </div>
      <div role="radiogroup" aria-label="Playlists" className="grid max-h-[28rem] gap-3 overflow-y-auto p-0.5 sm:grid-cols-2">
        {playlists.map((playlist) => {
          const state = availability?.(playlist) ?? { disabled: false };
          const checked = value === playlist.externalId;
          return (
            <label
              key={playlist.externalId}
              className={cn(
                "flex cursor-pointer gap-3 rounded-xl border bg-surface p-3 transition-all has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40",
                checked ? "border-accent shadow-[0_0_0_1px_var(--accent)]" : "border-border hover:border-border-strong",
                state.disabled && "cursor-not-allowed opacity-55 hover:border-border",
              )}
            >
              <input
                type="radio"
                name={name}
                className="sr-only"
                checked={checked}
                disabled={state.disabled}
                onChange={() => onChange(playlist)}
              />
              <PlaylistCover name={playlist.name} src={playlist.imageUrl} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{playlist.name}</span>
                <span className="block text-xs text-muted">{pluralize(playlist.trackCount, "track")}</span>
                {state.disabled && state.reason ? (
                  <span className="mt-1 flex items-center gap-1 text-xs text-muted">
                    <Lock aria-hidden className="size-3" /> {state.reason}
                  </span>
                ) : (
                  playlist.description && <span className="mt-1 line-clamp-1 block text-xs text-muted">{playlist.description}</span>
                )}
              </span>
              {playlist.visibility !== "PUBLIC" && (
                <Badge className="self-start">{playlist.visibility === "UNLISTED" ? "Unlisted" : "Private"}</Badge>
              )}
            </label>
          );
        })}
        {playlists.length === 0 && <p className="col-span-full py-6 text-center text-sm text-muted">No playlists match “{query}”.</p>}
      </div>
    </div>
  );
}
