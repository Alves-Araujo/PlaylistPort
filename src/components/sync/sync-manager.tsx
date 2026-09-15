"use client";

import { FlaskConical, Pause, Play, RefreshCw, Trash } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PLATFORM_INFO, platformName } from "@/domain/platform";
import { useApi } from "@/hooks/use-api";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import type { SyncDetailDto, SyncDirectionDto } from "@/lib/api-types";
import { formatTrackLabel, type NormalizedTrack } from "@/domain/music";
import { RelativeTime } from "../app/relative-time";
import { SyncStatusBadge } from "../app/status-badges";
import { DirectionIcon } from "../app/sync-card";
import { PlatformLabel } from "../platform/platform-mark";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { ConfirmDialog } from "../ui/dialog";
import { Alert } from "../ui/feedback";
import { Label, Select } from "../ui/form";
import { Switch } from "../ui/switch";
import { intervalOptions } from "./interval-options";
import { SyncActivity, SyncRuns } from "./sync-activity";

export function SyncManager({ initial, minInterval }: { initial: SyncDetailDto; minInterval: number }) {
  const router = useRouter();
  const { data, setData, reload } = useApi<SyncDetailDto>(`/api/syncs/${initial.sync.id}`, { initialData: initial, refreshInterval: 8_000 });
  const detail = data ?? initial;
  const { sync } = detail;
  const platforms = { A: sync.platformA, B: sync.platformB };
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "danger" | "info"; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const run = async (action: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      if (success) setMessage({ tone: "success", text: success });
      await reload();
    } catch (caught) {
      setMessage({ tone: "danger", text: caught instanceof ApiClientError ? caught.message : "Something went wrong." });
    } finally {
      setBusy(false);
    }
  };

  const patch = (body: Record<string, unknown>, success?: string) =>
    run(async () => {
      const updated = await apiFetch<SyncDetailDto["sync"]>(`/api/syncs/${sync.id}`, { method: "PATCH", json: body });
      setData({ ...detail, sync: { ...detail.sync, ...updated } });
    }, success);

  const simulate = (side: "A" | "B") =>
    run(async () => {
      const result = await apiFetch<{ action: "added" | "removed"; track: NormalizedTrack }>("/api/sandbox/changes", {
        method: "POST",
        json: { platform: platforms[side], playlistId: side === "A" ? sync.playlistAId : sync.playlistBId },
      });
      setMessage({
        tone: "info",
        text: `Simulated: “${formatTrackLabel(result.track)}” ${result.action} on ${platformName(platforms[side])}. Run the sync to propagate it.`,
      });
    });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="truncate text-2xl font-semibold tracking-tight">{sync.name}</h1>
            <SyncStatusBadge status={sync.status} />
          </div>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <PlatformLabel platform={sync.platformA} size="xs" />
            <DirectionIcon direction={sync.direction} className="size-4" />
            <PlatformLabel platform={sync.platformB} size="xs" />
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => run(() => apiFetch(`/api/syncs/${sync.id}/run`, { method: "POST" }), "Sync queued. Results appear below shortly.")} disabled={busy || sync.status === "PAUSED"}>
            <RefreshCw /> Run now
          </Button>
          {sync.status === "PAUSED" ? (
            <Button variant="outline" onClick={() => patch({ status: "ACTIVE" }, "Sync resumed.")} disabled={busy}>
              <Play /> Resume Sync
            </Button>
          ) : (
            <Button variant="outline" onClick={() => patch({ status: "PAUSED" }, "Sync paused.")} disabled={busy}>
              <Pause /> Pause Sync
            </Button>
          )}
          <Button variant="ghost" onClick={() => setConfirmDelete(true)} disabled={busy} className="text-danger hover:text-danger">
            <Trash /> Delete Sync
          </Button>
        </div>
      </div>

      {message && <Alert tone={message.tone}>{message.text}</Alert>}
      {sync.status === "ERROR" && (
        <Alert tone="danger" title="This sync needs attention" action={<Link href="/connections" className="text-sm font-medium underline">Check connections</Link>}>
          {sync.lastError ?? "The last check failed."} Resolve the issue, then press Run now.
        </Alert>
      )}
      {sync.status === "ACTIVE" && sync.lastError && <Alert tone="warning" title="Last check had a problem">{sync.lastError}</Alert>}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardContent>
            <dl className="grid gap-5 sm:grid-cols-2">
              <Info label="Source">
                <PlatformLabel platform={sync.platformA} size="xs" />
                <span className="mt-1 block truncate text-muted">“{sync.playlistAName}”</span>
              </Info>
              <Info label="Destination">
                <PlatformLabel platform={sync.platformB} size="xs" />
                <span className="mt-1 block truncate text-muted">“{sync.playlistBName}”</span>
              </Info>
              <Info label="Last sync">
                <RelativeTime date={sync.lastSyncedAt} fallback="Not yet" />
              </Info>
              <Info label="Next check">{sync.status === "ACTIVE" ? <RelativeTime date={sync.nextRunAt} /> : "Paused"}</Info>
              <Info label="Tracks in sync">
                <span className="tabular-nums">{sync.linkedTracks}</span>
              </Info>
              <Info label="Waiting for a match">
                <span className="tabular-nums">{sync.unmatchedTracks}</span>
              </Info>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Settings</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-1.5">
              <Label htmlFor="interval">Check for changes</Label>
              <Select id="interval" value={sync.intervalMinutes} onChange={(e) => patch({ intervalMinutes: Number(e.target.value) }, "Schedule updated.")} disabled={busy}>
                {intervalOptions(minInterval).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="direction">Direction</Label>
              <Select id="direction" value={sync.direction} onChange={(e) => patch({ direction: e.target.value as SyncDirectionDto }, "Direction updated.")} disabled={busy}>
                <option value="BIDIRECTIONAL">Two-way</option>
                <option value="A_TO_B">
                  {PLATFORM_INFO[sync.platformA].name} → {PLATFORM_INFO[sync.platformB].name}
                </option>
                <option value="B_TO_A">
                  {PLATFORM_INFO[sync.platformB].name} → {PLATFORM_INFO[sync.platformA].name}
                </option>
              </Select>
            </div>
            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="removals">Sync removals</Label>
              <Switch id="removals" label="Sync removals" checked={sync.propagateRemovals} onCheckedChange={(v) => patch({ propagateRemovals: v }, "Updated.")} disabled={busy} />
            </div>
          </CardContent>
        </Card>
      </div>

      {sync.isSandbox && (
        <Card className="border-warning/30">
          <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <FlaskConical aria-hidden className="size-5 shrink-0 text-warning" />
            <div className="flex-1 text-sm">
              <p className="font-medium">Try it in the sandbox</p>
              <p className="text-muted">Simulate someone editing a playlist directly on the platform, then run the sync.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => simulate("A")} disabled={busy}>
                Change on {platformName(sync.platformA)}
              </Button>
              <Button size="sm" variant="outline" onClick={() => simulate("B")} disabled={busy}>
                Change on {platformName(sync.platformB)}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {detail.unmatched.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Waiting for a match</CardTitle>
          </CardHeader>
          <CardContent className="pt-3">
            <ul className="space-y-2 text-sm">
              {detail.unmatched.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate">
                    {item.label} <span className="text-muted">· only on {platformName(platforms[item.side])}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted">
                    {item.nextAttemptAt ? (
                      <>
                        retry <RelativeTime date={item.nextAttemptAt} />
                      </>
                    ) : (
                      "no automatic retry"
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Recent changes</CardTitle>
          </CardHeader>
          <CardContent className="px-0 pt-2 pb-2">
            <SyncActivity events={detail.events} platforms={platforms} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Checks</CardTitle>
          </CardHeader>
          <CardContent className="px-0 pt-2 pb-2">
            <SyncRuns runs={detail.runs} platforms={platforms} />
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this sync?"
        description="Both playlists stay as they are. TuneBridge just stops keeping them in sync."
        confirmLabel="Delete sync"
        busy={busy}
        onConfirm={() =>
          run(async () => {
            await apiFetch(`/api/syncs/${sync.id}`, { method: "DELETE" });
            router.push("/syncs");
            router.refresh();
          })
        }
      />
    </div>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 text-sm">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 font-medium">{children}</dd>
    </div>
  );
}
