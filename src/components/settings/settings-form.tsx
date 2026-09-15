"use client";

import { CircleCheck, CircleX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PLATFORM_INFO, type Platform } from "@/domain/platform";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import type { SessionUserDto } from "@/lib/api-types";
import { ThemeSelector } from "../shell/theme-toggle";
import { Button } from "../ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "../ui/card";
import { ConfirmDialog } from "../ui/dialog";
import { Field, FieldHint, Input, Label } from "../ui/form";
import { Switch } from "../ui/switch";

interface SettingsFormProps {
  user: SessionUserDto;
  ai: { providerConfigured: boolean; providerName: string; policies: Record<Platform, { allowed: boolean; reason: string }> };
  retentionDays: number;
}

function band(score: number): string {
  if (score >= 90) return "Only very reliable matches are added automatically.";
  if (score >= 75) return "Very reliable and probable matches are added automatically.";
  return "Uncertain matches are added too — expect more alternatives to double-check.";
}

export function SettingsForm({ user, ai, retentionDays }: SettingsFormProps) {
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [threshold, setThreshold] = useState(user.autoAcceptThreshold);
  const [aiEnabled, setAiEnabled] = useState(user.aiAssistEnabled);
  const [saving, setSaving] = useState<string | null>(null);
  const [status, setStatus] = useState<{ section: string; text: string; error?: boolean } | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);

  const save = async (section: string, body: Record<string, unknown>) => {
    setSaving(section);
    setStatus(null);
    try {
      await apiFetch("/api/settings", { method: "PATCH", json: body });
      setStatus({ section, text: "Saved" });
      router.refresh();
    } catch (caught) {
      setStatus({ section, text: caught instanceof ApiClientError ? caught.message : "Couldn't save.", error: true });
    } finally {
      setSaving(null);
    }
  };

  const renderStatus = (section: string) =>
    status?.section === section ? (
      <span role="status" className={status.error ? "text-sm text-danger" : "text-sm text-success"}>
        {status.text}
      </span>
    ) : null;

  const deleteAccount = async () => {
    setDeleting(true);
    try {
      await apiFetch("/api/account", { method: "DELETE" });
      router.replace("/");
      router.refresh();
    } catch {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
        </CardHeader>
        <CardContent>
          <Field className="max-w-sm">
            <Label htmlFor="name">Display name</Label>
            <Input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </Field>
        </CardContent>
        <CardFooter className="justify-end">
          {renderStatus("profile")}
          <Button size="sm" onClick={() => save("profile", { name })} disabled={saving === "profile" || !name.trim()}>
            Save
          </Button>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>Choose a theme or follow your system.</CardDescription>
        </CardHeader>
        <CardContent>
          <ThemeSelector />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Matching</CardTitle>
          <CardDescription>How confident a match must be before a track is added without asking you.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between">
            <Label htmlFor="threshold">Auto-accept threshold</Label>
            <span className="font-mono text-sm tabular-nums">{threshold}</span>
          </div>
          <input
            id="threshold"
            type="range"
            min={50}
            max={100}
            step={5}
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
            className="w-full accent-[var(--accent)]"
            aria-describedby="threshold-hint"
          />
          <FieldHint id="threshold-hint">
            {band(threshold)} Matches below 50 are never selected automatically.
          </FieldHint>
        </CardContent>
        <CardFooter className="justify-end">
          {renderStatus("matching")}
          <Button size="sm" onClick={() => save("matching", { autoAcceptThreshold: threshold })} disabled={saving === "matching"}>
            Save
          </Button>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>AI assistance</CardTitle>
          <CardDescription>
            Optional tie-breaker for near-identical candidates. Only title, artists, album and duration are sent — never ids, links or personal data.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <Label htmlFor="ai">Use AI when matches are ambiguous</Label>
              {!ai.providerConfigured && <FieldHint className="mt-1">No AI provider is configured on this server (AI_PROVIDER).</FieldHint>}
            </div>
            <Switch
              id="ai"
              label="Use AI when matches are ambiguous"
              checked={aiEnabled}
              disabled={!ai.providerConfigured || saving === "ai"}
              onCheckedChange={(value) => {
                setAiEnabled(value);
                void save("ai", { aiAssistEnabled: value });
              }}
            />
          </div>
          <div className="rounded-xl border border-border">
            <p className="border-b border-border px-4 py-2.5 text-xs font-medium text-muted">Platform data policies</p>
            <ul className="divide-y divide-border">
              {(Object.keys(ai.policies) as Platform[])
                .filter((p) => PLATFORM_INFO[p].available)
                .map((platform) => {
                  const policy = ai.policies[platform];
                  return (
                    <li key={platform} className="flex gap-3 px-4 py-3 text-sm">
                      {policy.allowed ? (
                        <CircleCheck aria-label="Allowed" className="mt-0.5 size-4 shrink-0 text-success" />
                      ) : (
                        <CircleX aria-label="Not allowed" className="mt-0.5 size-4 shrink-0 text-danger" />
                      )}
                      <div>
                        <p className="font-medium">{PLATFORM_INFO[platform].name}</p>
                        <p className="text-xs text-muted">{policy.reason}</p>
                      </div>
                    </li>
                  );
                })}
            </ul>
          </div>
          {renderStatus("ai")}
        </CardContent>
      </Card>

      <Card className="border-danger/30">
        <CardHeader>
          <CardTitle>Data &amp; privacy</CardTitle>
          <CardDescription>
            Data obtained from YouTube is kept for at most {retentionDays} days. Disconnecting a platform deletes its data.
          </CardDescription>
        </CardHeader>
        <CardFooter className="justify-between">
          <p className="text-sm text-muted">Delete your account and everything associated with it.</p>
          <Button variant="danger" size="sm" onClick={() => setDeleteOpen(true)}>
            Delete account
          </Button>
        </CardFooter>
      </Card>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete your account?"
        description="All connections are revoked and all migrations, syncs and settings are permanently deleted. Your playlists on the platforms are not touched."
        confirmLabel={deleting ? "Deleting…" : "Delete account"}
        busy={deleting}
        confirmDisabled={confirmText !== "DELETE"}
        onConfirm={deleteAccount}
      >
        <Field className="pt-3">
          <Label htmlFor="confirm-delete">Type DELETE to confirm</Label>
          <Input id="confirm-delete" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
        </Field>
      </ConfirmDialog>
    </div>
  );
}
