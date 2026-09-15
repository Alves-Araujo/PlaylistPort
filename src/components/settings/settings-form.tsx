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

const DELETE_CONFIRMATION = "EXCLUIR";

interface SettingsFormProps {
  user: SessionUserDto;
  ai: { providerConfigured: boolean; providerName: string; policies: Record<Platform, { allowed: boolean; reason: string }> };
  retentionDays: number;
}

function band(score: number): string {
  if (score >= 90) return "Só correspondências muito confiáveis são adicionadas automaticamente.";
  if (score >= 75) return "Correspondências muito confiáveis e prováveis são adicionadas automaticamente.";
  return "Correspondências incertas também são adicionadas — espere mais alternativas para conferir.";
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
      setStatus({ section, text: "Salvo" });
      router.refresh();
    } catch (caught) {
      setStatus({ section, text: caught instanceof ApiClientError ? caught.message : "Não foi possível salvar.", error: true });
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
          <CardTitle>Perfil</CardTitle>
        </CardHeader>
        <CardContent>
          <Field className="max-w-sm">
            <Label htmlFor="name">Nome de exibição</Label>
            <Input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </Field>
        </CardContent>
        <CardFooter className="justify-end">
          {renderStatus("profile")}
          <Button size="sm" onClick={() => save("profile", { name })} disabled={saving === "profile" || !name.trim()}>
            Salvar
          </Button>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Aparência</CardTitle>
          <CardDescription>Escolha um tema ou siga o do sistema.</CardDescription>
        </CardHeader>
        <CardContent>
          <ThemeSelector />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Correspondência de faixas</CardTitle>
          <CardDescription>Quão confiável uma correspondência precisa ser para a faixa ser adicionada sem perguntar a você.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between">
            <Label htmlFor="threshold">Limite de aceitação automática</Label>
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
          <FieldHint id="threshold-hint">{band(threshold)} Correspondências abaixo de 50 nunca são escolhidas automaticamente.</FieldHint>
        </CardContent>
        <CardFooter className="justify-end">
          {renderStatus("matching")}
          <Button size="sm" onClick={() => save("matching", { autoAcceptThreshold: threshold })} disabled={saving === "matching"}>
            Salvar
          </Button>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Assistência de IA</CardTitle>
          <CardDescription>
            Desempate opcional para candidatas quase idênticas. Só são enviados título, artistas, álbum e duração — nunca ids, links ou dados pessoais.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <Label htmlFor="ai">Usar IA quando a correspondência for ambígua</Label>
              {!ai.providerConfigured && <FieldHint className="mt-1">Nenhum provedor de IA está configurado neste servidor (AI_PROVIDER).</FieldHint>}
            </div>
            <Switch
              id="ai"
              label="Usar IA quando a correspondência for ambígua"
              checked={aiEnabled}
              disabled={!ai.providerConfigured || saving === "ai"}
              onCheckedChange={(value) => {
                setAiEnabled(value);
                void save("ai", { aiAssistEnabled: value });
              }}
            />
          </div>
          <div className="rounded-xl border border-border">
            <p className="border-b border-border px-4 py-2.5 text-xs font-medium text-muted">Políticas de dados das plataformas</p>
            <ul className="divide-y divide-border">
              {(Object.keys(ai.policies) as Platform[])
                .filter((p) => PLATFORM_INFO[p].available)
                .map((platform) => {
                  const policy = ai.policies[platform];
                  return (
                    <li key={platform} className="flex gap-3 px-4 py-3 text-sm">
                      {policy.allowed ? (
                        <CircleCheck aria-label="Permitido" className="mt-0.5 size-4 shrink-0 text-success" />
                      ) : (
                        <CircleX aria-label="Não permitido" className="mt-0.5 size-4 shrink-0 text-danger" />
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
          <CardTitle>Dados e privacidade</CardTitle>
          <CardDescription>
            Dados obtidos do YouTube são mantidos por no máximo {retentionDays} dias. Desconectar uma plataforma apaga os dados dela.
          </CardDescription>
        </CardHeader>
        <CardFooter className="justify-between">
          <p className="text-sm text-muted">Exclua sua conta e tudo o que está associado a ela.</p>
          <Button variant="danger" size="sm" onClick={() => setDeleteOpen(true)}>
            Excluir conta
          </Button>
        </CardFooter>
      </Card>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Excluir sua conta?"
        description="Todas as conexões são revogadas e todas as migrações, sincronizações e configurações são apagadas permanentemente. Suas playlists nas plataformas não são alteradas."
        confirmLabel={deleting ? "Excluindo…" : "Excluir conta"}
        busy={deleting}
        confirmDisabled={confirmText !== DELETE_CONFIRMATION}
        onConfirm={deleteAccount}
      >
        <Field className="pt-3">
          <Label htmlFor="confirm-delete">Digite {DELETE_CONFIRMATION} para confirmar</Label>
          <Input id="confirm-delete" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
        </Field>
      </ConfirmDialog>
    </div>
  );
}
