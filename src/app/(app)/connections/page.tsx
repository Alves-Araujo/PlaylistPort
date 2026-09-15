import type { Metadata } from "next";
import { connectHref } from "@/components/app/platform-connection-card";
import { SandboxNotice } from "@/components/app/sandbox-notice";
import { DisconnectButton } from "@/components/connections/disconnect-button";
import { PlatformMark } from "@/components/platform/platform-mark";
import { Badge } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, PageHeader } from "@/components/ui/feedback";
import type { Platform } from "@/domain/platform";
import { cn } from "@/lib/cn";
import { formatDateHeading } from "@/lib/format";
import { requireUser } from "@/server/auth/session";
import { getPlatformsForUser } from "@/server/services/connection-service";

export const metadata: Metadata = { title: "Conexões" };

const NOTES: Partial<Record<Platform, string[]>> = {
  SPOTIFY: [
    "Só é possível ler playlists que você criou ou em que colabora (restrição da API do Spotify).",
    "Apps em modo de desenvolvimento aceitam até 5 usuários, cadastrados no Spotify Developer Dashboard.",
  ],
  YOUTUBE: [
    "Usa a YouTube Data API. Playlists criadas aqui aparecem na sua biblioteca do YouTube Music.",
    "O app tem uma cota diária compartilhada (≈100 buscas). Migrações grandes continuam automaticamente no dia seguinte.",
  ],
};

export default async function ConnectionsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const [{ error }, user] = await Promise.all([searchParams, requireUser()]);
  const platforms = await getPlatformsForUser(user);

  return (
    <div className="space-y-8">
      <PageHeader title="Conexões" description="Autorize plataformas de música. Você pode desconectar quando quiser." />
      {user.isSandbox && <SandboxNotice />}
      {error && <Alert tone="danger">{error}</Alert>}

      <div className="grid gap-4 lg:grid-cols-2">
        {platforms
          .filter((p) => p.available)
          .map((platform) => {
            const connection = platform.connection;
            return (
              <Card key={platform.id} className="flex flex-col p-5 sm:p-6">
                <div className="flex items-start gap-4">
                  <PlatformMark platform={platform.id} size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold">{platform.name}</h2>
                      {connection?.status === "ACTIVE" && !connection.isSandbox && (
                        <Badge tone="success" dot>
                          Conectado
                        </Badge>
                      )}
                      {connection?.isSandbox && (
                        <Badge tone="warning" dot>
                          Simulado
                        </Badge>
                      )}
                      {connection && connection.status !== "ACTIVE" && (
                        <Badge tone="danger" dot>
                          Reconexão necessária
                        </Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-sm text-muted">
                      {connection ? `${connection.displayName} · desde ${formatDateHeading(connection.connectedAt)}` : platform.description}
                    </p>
                  </div>
                </div>

                {connection?.lastError && (
                  <Alert tone="danger" className="mt-4">
                    {connection.lastError}
                  </Alert>
                )}

                <ul className="mt-4 space-y-1.5 text-xs text-muted">
                  {(NOTES[platform.id] ?? []).map((note) => (
                    <li key={note} className="flex gap-2">
                      <span aria-hidden>•</span>
                      {note}
                    </li>
                  ))}
                </ul>

                {connection && connection.scopes.length > 0 && !connection.isSandbox && (
                  <details className="mt-3 text-xs text-muted">
                    <summary className="cursor-pointer select-none hover:text-foreground">Permissões concedidas</summary>
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {connection.scopes.map((scope) => (
                        <li key={scope} className="rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-[11px]">
                          {scope.replace("https://www.googleapis.com/auth/", "")}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}

                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">
                  {!connection && (
                    <a
                      href={connectHref(platform, "/connections")}
                      aria-disabled={!platform.configured}
                      className={cn(buttonStyles("primary", "sm"), !platform.configured && "pointer-events-none opacity-40")}
                    >
                      {user.isSandbox ? `Conectar ${platform.name} (simulado)` : `Conectar ${platform.name}`}
                    </a>
                  )}
                  {connection && connection.status !== "ACTIVE" && (
                    <a href={connectHref(platform, "/connections")} className={buttonStyles("primary", "sm")}>
                      Reconectar
                    </a>
                  )}
                  {!platform.configured && !connection && (
                    <span className="text-xs text-muted">Adicione as credenciais OAuth ao .env para ativar.</span>
                  )}
                  {connection && (
                    <div className="ml-auto flex w-full flex-col items-end sm:w-auto">
                      <DisconnectButton platform={platform} />
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
      </div>

      <section aria-labelledby="coming-soon" className="space-y-3">
        <h2 id="coming-soon" className="text-sm font-semibold">
          Em breve
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {platforms
            .filter((p) => !p.available)
            .map((platform) => (
              <div key={platform.id} className="flex items-center gap-3 rounded-xl border border-dashed border-border p-4 text-sm">
                <PlatformMark platform={platform.id} className="opacity-70" />
                <span className="flex-1 font-medium text-muted">{platform.name}</span>
                <Badge>{platform.roadmap}</Badge>
              </div>
            ))}
        </div>
      </section>
    </div>
  );
}
