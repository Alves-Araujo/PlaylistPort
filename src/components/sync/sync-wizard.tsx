"use client";

import { ArrowLeft, ArrowLeftRight, ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Visibility } from "@/domain/music";
import { PLATFORM_INFO, type Platform } from "@/domain/platform";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import type { PlatformDto, PlaylistDto, SyncDirectionDto, SyncSummaryDto } from "@/lib/api-types";
import { cn } from "@/lib/cn";
import { visibilityOptions } from "../migration/visibility";
import { PlatformMark } from "../platform/platform-mark";
import { PlaylistPicker } from "../playlists/playlist-picker";
import { Button } from "../ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "../ui/card";
import { Alert } from "../ui/feedback";
import { Field, FieldHint, Input, Label, Select } from "../ui/form";
import { RadioCard } from "../ui/radio-card";
import { Switch } from "../ui/switch";
import { intervalOptions } from "./interval-options";

interface SyncWizardProps {
  platforms: PlatformDto[];
  initialPlatformA: Platform | null;
  initialPlaylistA: string | null;
  minInterval: number;
  defaultInterval: number;
}

export function SyncWizard({ platforms, initialPlatformA, initialPlaylistA, minInterval, defaultInterval }: SyncWizardProps) {
  const router = useRouter();
  const connected = platforms.filter((p) => p.available && p.connection?.status === "ACTIVE");
  const [platformA, setPlatformA] = useState<Platform | null>(initialPlatformA ?? connected[0]?.id ?? null);
  const [playlistA, setPlaylistA] = useState<PlaylistDto | null>(null);
  const [playlistAId, setPlaylistAId] = useState<string | null>(initialPlaylistA);
  const platformB = connected.find((p) => p.id !== platformA)?.id ?? null;
  const [mode, setMode] = useState<"NEW" | "EXISTING">("NEW");
  const [name, setName] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("PRIVATE");
  const [playlistB, setPlaylistB] = useState<PlaylistDto | null>(null);
  const [direction, setDirection] = useState<SyncDirectionDto>("BIDIRECTIONAL");
  const [interval, setIntervalMinutes] = useState(Math.max(defaultInterval, minInterval));
  const [propagateRemovals, setPropagateRemovals] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (connected.length < 2) {
    return (
      <Alert tone="info" title="Connect two platforms first">
        A sync links a playlist on one platform with a playlist on another.
      </Alert>
    );
  }

  const valid = Boolean(platformA && playlistA && platformB && (mode === "NEW" ? name.trim() : playlistB));
  const nameA = platformA ? PLATFORM_INFO[platformA].name : "";
  const nameB = platformB ? PLATFORM_INFO[platformB].name : "";

  const create = async () => {
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      const sync = await apiFetch<SyncSummaryDto>("/api/syncs", {
        method: "POST",
        json: {
          platformA,
          playlistAId: playlistA!.externalId,
          platformB,
          target: mode === "NEW" ? { mode, name: name.trim(), visibility } : { mode, playlistId: playlistB!.externalId },
          direction,
          intervalMinutes: interval,
          propagateRemovals,
        },
      });
      router.push(`/syncs/${sync.id}`);
    } catch (caught) {
      setError(caught instanceof ApiClientError ? caught.message : "Couldn't create the sync.");
      setBusy(false);
    }
  };

  const directions: Array<{ value: SyncDirectionDto; label: string; icon: typeof ArrowLeftRight; hint: string }> = [
    { value: "BIDIRECTIONAL", label: "Two-way", icon: ArrowLeftRight, hint: "Changes on either side are copied." },
    { value: "A_TO_B", label: `${nameA} → ${nameB}`, icon: ArrowRight, hint: `Only ${nameA} changes are copied.` },
    { value: "B_TO_A", label: `${nameB} → ${nameA}`, icon: ArrowLeft, hint: `Only ${nameB} changes are copied.` },
  ];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>1. Playlist</CardTitle>
          <CardDescription>Choose the playlist to keep in sync.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div role="radiogroup" aria-label="Platform" className="flex flex-wrap gap-2">
            {connected.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={platformA === p.id}
                onClick={() => {
                  setPlatformA(p.id);
                  setPlaylistA(null);
                  setPlaylistAId(null);
                  setPlaylistB(null);
                }}
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
                  platformA === p.id ? "border-accent bg-accent-soft/40" : "border-border hover:bg-surface-2",
                )}
              >
                <PlatformMark platform={p.id} size="xs" /> {p.name}
              </button>
            ))}
          </div>
          {platformA && (
            <PlaylistPicker
              key={platformA}
              platform={platformA}
              name="sync-playlist-a"
              value={playlistAId}
              onChange={(p) => {
                setPlaylistA(p);
                setPlaylistAId(p.externalId);
                setName((current) => current || p.name);
              }}
              availability={(p) => (p.canEdit && p.canReadItems ? { disabled: false } : { disabled: true, reason: "Only playlists you can edit" })}
            />
          )}
        </CardContent>
      </Card>

      {platformB && (
        <Card>
          <CardHeader>
            <CardTitle>2. Sync with {nameB}</CardTitle>
            <CardDescription>Create a matching playlist or link one you already have.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div role="radiogroup" aria-label="Destination playlist" className="grid gap-3 sm:grid-cols-2">
              <RadioCard name="sync-mode" value="NEW" checked={mode === "NEW"} onChange={() => setMode("NEW")}>
                <span>
                  <span className="block font-medium">Create new playlist</span>
                  <span className="block text-sm text-muted">Filled on the first sync</span>
                </span>
              </RadioCard>
              <RadioCard name="sync-mode" value="EXISTING" checked={mode === "EXISTING"} onChange={() => setMode("EXISTING")}>
                <span>
                  <span className="block font-medium">Existing playlist</span>
                  <span className="block text-sm text-muted">Both playlists are merged</span>
                </span>
              </RadioCard>
            </div>
            {mode === "NEW" ? (
              <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
                <Field>
                  <Label htmlFor="sync-name">Name</Label>
                  <Input id="sync-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={150} />
                </Field>
                <Field>
                  <Label htmlFor="sync-visibility">Visibility</Label>
                  <Select id="sync-visibility" value={visibility} onChange={(e) => setVisibility(e.target.value as Visibility)}>
                    {visibilityOptions(platformB).map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            ) : (
              <PlaylistPicker
                key={platformB}
                platform={platformB}
                name="sync-playlist-b"
                value={playlistB?.externalId ?? null}
                onChange={setPlaylistB}
                availability={(p) => (p.canEdit ? { disabled: false } : { disabled: true, reason: "You can't edit this playlist" })}
              />
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>3. Options</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <fieldset>
            <legend className="text-[13px] font-medium">Direction</legend>
            <div className="mt-2 grid gap-3 sm:grid-cols-3">
              {directions.map(({ value, label, icon: Icon, hint }) => (
                <RadioCard key={value} name="direction" value={value} checked={direction === value} onChange={() => setDirection(value)}>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-sm font-medium">
                      <Icon aria-hidden className="size-4 text-accent" /> <span className="truncate">{label}</span>
                    </span>
                    <span className="mt-1 block text-xs text-muted">{hint}</span>
                  </span>
                </RadioCard>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-6 sm:grid-cols-2">
            <Field>
              <Label htmlFor="sync-interval">Check for changes</Label>
              <Select id="sync-interval" value={interval} onChange={(e) => setIntervalMinutes(Number(e.target.value))}>
                {intervalOptions(minInterval).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
              <FieldHint>Longer intervals use less of the platforms&apos; API quota.</FieldHint>
            </Field>
            <div className="flex items-start justify-between gap-4">
              <div>
                <Label htmlFor="sync-removals">Sync removals</Label>
                <FieldHint className="mt-1">When a track is removed on one side, remove it on the other.</FieldHint>
              </div>
              <Switch id="sync-removals" checked={propagateRemovals} onCheckedChange={setPropagateRemovals} label="Sync removals" />
            </div>
          </div>
        </CardContent>
        <CardFooter className="flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
          {error ? <p className="text-sm font-medium text-danger">{error}</p> : <span className="text-sm text-muted">The first sync starts right away.</span>}
          <Button onClick={create} disabled={!valid || busy}>
            {busy ? "Creating…" : "Create sync"}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
