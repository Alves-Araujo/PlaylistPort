"use client";

import { ArrowLeft, ArrowRight, Info } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Visibility } from "@/domain/music";
import { PLATFORM_INFO, type Platform } from "@/domain/platform";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import type { MigrationJobDto, PlatformDto, PlaylistDto } from "@/lib/api-types";
import { PlatformLabel, PlatformMark } from "../platform/platform-mark";
import { PlaylistCover } from "../playlists/playlist-cover";
import { PlaylistPicker } from "../playlists/playlist-picker";
import { Button } from "../ui/button";
import { Card, CardContent, CardFooter } from "../ui/card";
import { Alert } from "../ui/feedback";
import { Field, FieldHint, Input, Label, Select, Textarea } from "../ui/form";
import { RadioCard } from "../ui/radio-card";
import { Stepper } from "./stepper";
import { visibilityOptions } from "./visibility";

const STEPS = ["Source", "Playlist", "Destination", "Target playlist", "Review"];

interface WizardProps {
  platforms: PlatformDto[];
  initialSource: Platform | null;
  initialPlaylistId: string | null;
  isSandbox: boolean;
}

function PlatformChoice({
  platforms,
  value,
  onChange,
  exclude,
  name,
}: {
  platforms: PlatformDto[];
  value: Platform | null;
  onChange: (p: Platform) => void;
  exclude?: Platform | null;
  name: string;
}) {
  return (
    <div role="radiogroup" className="grid gap-3 sm:grid-cols-2">
      {platforms
        .filter((p) => p.available && p.id !== exclude)
        .map((platform) => {
          const connected = platform.connection?.status === "ACTIVE";
          return (
            <RadioCard key={platform.id} name={name} value={platform.id} checked={value === platform.id} disabled={!connected} onChange={() => onChange(platform.id)}>
              <span className="flex w-full items-center gap-3">
                <PlatformMark platform={platform.id} size="lg" />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{platform.name}</span>
                  <span className="block truncate text-sm text-muted">{connected ? platform.connection!.displayName : "Not connected"}</span>
                </span>
              </span>
            </RadioCard>
          );
        })}
    </div>
  );
}

export function MigrationWizard({ platforms, initialSource, initialPlaylistId, isSandbox }: WizardProps) {
  const router = useRouter();
  const [step, setStep] = useState(initialSource ? 1 : 0);
  const [source, setSource] = useState<Platform | null>(initialSource);
  const [sourcePlaylist, setSourcePlaylist] = useState<PlaylistDto | null>(null);
  const [sourcePlaylistId, setSourcePlaylistId] = useState<string | null>(initialPlaylistId);
  const [target, setTarget] = useState<Platform | null>(null);
  const [mode, setMode] = useState<"NEW" | "EXISTING">("NEW");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("PRIVATE");
  const [existing, setExisting] = useState<PlaylistDto | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ message: string; migrationId?: string } | null>(null);

  const connectedCount = platforms.filter((p) => p.available && p.connection?.status === "ACTIVE").length;

  const selectSourcePlaylist = (playlist: PlaylistDto) => {
    setSourcePlaylist(playlist);
    setSourcePlaylistId(playlist.externalId);
    setName((current) => (current && sourcePlaylist && current !== sourcePlaylist.name ? current : playlist.name));
    setDescription(playlist.description ?? "");
  };

  const canContinue = [
    Boolean(source),
    Boolean(sourcePlaylist),
    Boolean(target),
    mode === "NEW" ? name.trim().length > 0 : Boolean(existing),
    true,
  ][step];

  const start = async () => {
    if (!source || !sourcePlaylist || !target) return;
    setSubmitting(true);
    setError(null);
    try {
      const job = await apiFetch<MigrationJobDto>("/api/migrations", {
        method: "POST",
        json: {
          sourcePlatform: source,
          sourcePlaylistId: sourcePlaylist.externalId,
          targetPlatform: target,
          target:
            mode === "NEW"
              ? { mode, name: name.trim(), description: description.trim() || null, visibility }
              : { mode, playlistId: existing!.externalId },
        },
      });
      router.push(`/migrations/${job.id}`);
    } catch (caught) {
      const apiError = caught instanceof ApiClientError ? caught : null;
      setError({ message: apiError?.message ?? "Couldn't start the migration.", migrationId: apiError?.details?.migrationId as string | undefined });
      setSubmitting(false);
    }
  };

  if (connectedCount < 2) {
    return (
      <Alert tone="info" title="Connect two platforms first" action={<Link href="/connections" className="text-sm font-medium underline">Go to connections</Link>}>
        A migration needs a source and a destination account.
      </Alert>
    );
  }

  return (
    <Card>
      <CardContent className="space-y-8">
        <Stepper steps={STEPS} current={step} />

        <div key={step} className="animate-slide-up space-y-5">
          {step === 0 && (
            <>
              <StepTitle title="Choose source" description="Where is the playlist today?" />
              <PlatformChoice
                name="source"
                platforms={platforms}
                value={source}
                onChange={(p) => {
                  setSource(p);
                  setSourcePlaylist(null);
                  setSourcePlaylistId(null);
                  if (target === p) setTarget(null);
                }}
              />
            </>
          )}

          {step === 1 && source && (
            <>
              <StepTitle title="Choose a playlist" description={`Your playlists on ${PLATFORM_INFO[source].name}.`} />
              <PlaylistPicker
                platform={source}
                name="source-playlist"
                value={sourcePlaylistId}
                onChange={selectSourcePlaylist}
                availability={(p) => (p.canReadItems ? { disabled: false } : { disabled: true, reason: "Only your own or collaborative playlists" })}
              />
            </>
          )}

          {step === 2 && (
            <>
              <StepTitle title="Choose destination" description="Where should the playlist go?" />
              <PlatformChoice
                name="target"
                platforms={platforms}
                exclude={source}
                value={target}
                onChange={(p) => {
                  setTarget(p);
                  setExisting(null);
                  setVisibility("PRIVATE");
                }}
              />
            </>
          )}

          {step === 3 && target && (
            <>
              <StepTitle title="Target playlist" description={`Create a new playlist on ${PLATFORM_INFO[target].name} or add to one you already have.`} />
              <div role="radiogroup" aria-label="Target playlist" className="grid gap-3 sm:grid-cols-2">
                <RadioCard name="mode" value="NEW" checked={mode === "NEW"} onChange={() => setMode("NEW")}>
                  <span>
                    <span className="block font-medium">Create new playlist</span>
                    <span className="block text-sm text-muted">Recommended</span>
                  </span>
                </RadioCard>
                <RadioCard name="mode" value="EXISTING" checked={mode === "EXISTING"} onChange={() => setMode("EXISTING")}>
                  <span>
                    <span className="block font-medium">Existing playlist</span>
                    <span className="block text-sm text-muted">Tracks already there are skipped</span>
                  </span>
                </RadioCard>
              </div>

              {mode === "NEW" ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field className="sm:col-span-2">
                    <Label htmlFor="playlist-name">Name</Label>
                    <Input id="playlist-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={150} required />
                  </Field>
                  <Field className="sm:col-span-2">
                    <Label htmlFor="playlist-description">Description</Label>
                    <Textarea id="playlist-description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} />
                  </Field>
                  <Field>
                    <Label htmlFor="playlist-visibility">Visibility</Label>
                    <Select id="playlist-visibility" value={visibility} onChange={(e) => setVisibility(e.target.value as Visibility)}>
                      {visibilityOptions(target).map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                    <FieldHint>{target === "SPOTIFY" ? "Spotify has no unlisted option." : "Unlisted playlists are only visible with the link."}</FieldHint>
                  </Field>
                </div>
              ) : (
                <PlaylistPicker
                  platform={target}
                  name="target-playlist"
                  value={existing?.externalId ?? null}
                  onChange={setExisting}
                  availability={(p) => (p.canEdit ? { disabled: false } : { disabled: true, reason: "You can't edit this playlist" })}
                />
              )}
            </>
          )}

          {step === 4 && source && sourcePlaylist && target && (
            <>
              <StepTitle title="Review" description="Everything look right?" />
              <dl className="grid gap-3 sm:grid-cols-2">
                <SummaryBlock label="Source">
                  <PlatformLabel platform={source} />
                  <PlaylistLine name={sourcePlaylist.name} imageUrl={sourcePlaylist.imageUrl} />
                </SummaryBlock>
                <SummaryBlock label="Destination">
                  <PlatformLabel platform={target} />
                  <PlaylistLine
                    name={mode === "NEW" ? name : existing!.name}
                    imageUrl={mode === "NEW" ? null : existing!.imageUrl}
                    hint={mode === "NEW" ? `New · ${visibilityOptions(target).find((v) => v.value === visibility)?.label}` : "Existing playlist"}
                  />
                </SummaryBlock>
                <SummaryBlock label="Tracks" className="sm:col-span-2">
                  <p className="text-2xl font-semibold tabular-nums">{sourcePlaylist.trackCount.toLocaleString("en-US")}</p>
                </SummaryBlock>
              </dl>
              {target === "YOUTUBE" && !isSandbox && (
                <Alert tone="info" title="About YouTube limits">
                  YouTube allows this app about 100 track searches per day across all users. Tracks matched before are reused, and larger playlists continue automatically after the daily reset.
                </Alert>
              )}
              {error && (
                <Alert tone="danger">
                  {error.message}{" "}
                  {error.migrationId && <Link href={`/migrations/${error.migrationId}`}>View migration</Link>}
                </Alert>
              )}
            </>
          )}
        </div>
      </CardContent>
      <CardFooter className="justify-between">
        <Button variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0 || submitting}>
          <ArrowLeft /> Back
        </Button>
        {step < STEPS.length - 1 ? (
          <Button onClick={() => setStep((s) => s + 1)} disabled={!canContinue}>
            Continue <ArrowRight />
          </Button>
        ) : (
          <Button onClick={start} disabled={submitting}>
            {submitting ? "Starting…" : "Start Migration"}
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}

function StepTitle({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <p className="text-sm text-muted">{description}</p>
    </div>
  );
}

function SummaryBlock({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`space-y-3 rounded-xl border border-border bg-surface-2/40 p-4 ${className ?? ""}`}>
      <dt className="text-xs font-medium tracking-wide text-muted uppercase">{label}</dt>
      <dd className="space-y-3 text-sm">{children}</dd>
    </div>
  );
}

function PlaylistLine({ name, imageUrl, hint }: { name: string; imageUrl?: string | null; hint?: string }) {
  return (
    <span className="flex items-center gap-3">
      <PlaylistCover name={name} src={imageUrl} className="size-10" />
      <span className="min-w-0">
        <span className="block truncate font-medium">“{name}”</span>
        {hint && (
          <span className="flex items-center gap-1 text-xs text-muted">
            <Info aria-hidden className="size-3" /> {hint}
          </span>
        )}
      </span>
    </span>
  );
}
