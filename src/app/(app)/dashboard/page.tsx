import { ArrowRight, Plus, RefreshCw, Workflow } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { MigrationRow } from "@/components/app/migration-row";
import { PlatformConnectionCard } from "@/components/app/platform-connection-card";
import { QuotaCard } from "@/components/app/quota-card";
import { SandboxNotice } from "@/components/app/sandbox-notice";
import { SyncCard } from "@/components/app/sync-card";
import { PlatformMark } from "@/components/platform/platform-mark";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/feedback";
import { requireUser } from "@/server/auth/session";
import { getYouTubeQuotaUsage } from "@/server/services/account-service";
import { getPlatformsForUser } from "@/server/services/connection-service";
import { listMigrations } from "@/server/services/migration-service";
import { listSyncs } from "@/server/services/sync-service";

export const metadata: Metadata = { title: "Painel" };

export default async function DashboardPage() {
  const user = await requireUser();
  const [platforms, migrations, syncs] = await Promise.all([getPlatformsForUser(user), listMigrations(user.id, 5), listSyncs(user.id)]);
  const available = platforms.filter((p) => p.available);
  const upcoming = platforms.filter((p) => !p.available);
  const youtube = platforms.find((p) => p.id === "YOUTUBE")?.connection;
  const quota = youtube && !youtube.isSandbox ? await getYouTubeQuotaUsage().catch(() => null) : null;
  const connectedCount = available.filter((p) => p.connection?.status === "ACTIVE").length;

  return (
    <div className="space-y-10">
      <PageHeader
        title={`Olá, ${user.name.split(" ")[0]}`}
        description="Migre playlists entre plataformas e mantenha tudo sincronizado."
        actions={
          <>
            <ButtonLink href="/syncs/new" variant="outline">
              <RefreshCw /> Nova sincronização
            </ButtonLink>
            <ButtonLink href="/migrate">
              <Plus /> Nova migração
            </ButtonLink>
          </>
        }
      />

      {user.isSandbox && <SandboxNotice />}

      <section aria-labelledby="platforms-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="platforms-heading" className="text-sm font-semibold">
            Plataformas conectadas
          </h2>
          <Link href="/connections" className="text-sm text-muted hover:text-foreground">
            Gerenciar
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {available.map((platform) => (
            <PlatformConnectionCard key={platform.id} platform={platform} sandbox={user.isSandbox} />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>Em breve:</span>
          {upcoming.map((p) => (
            <span key={p.id} className="inline-flex items-center gap-1.5 rounded-full border border-border px-2 py-1">
              <PlatformMark platform={p.id} size="xs" /> {p.name}
            </span>
          ))}
        </div>
      </section>

      {connectedCount < 2 && (
        <Card className="overflow-hidden">
          <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
              <Workflow aria-hidden className="size-5" />
            </div>
            <div className="flex-1">
              <p className="font-medium">Conecte as duas plataformas para começar</p>
              <p className="text-sm text-muted">Uma migração precisa de uma conta de origem e uma de destino.</p>
            </div>
            <ButtonLink href="/connections" variant="outline">
              Ir para conexões <ArrowRight />
            </ButtonLink>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Migrações recentes</CardTitle>
            <Link href="/history" className="text-sm text-muted hover:text-foreground">
              Ver todas
            </Link>
          </CardHeader>
          <CardContent className="px-2 pt-3 sm:px-3">
            {migrations.length === 0 ? (
              <EmptyState
                icon={Workflow}
                title="Nenhuma migração ainda"
                description="Sua primeira playlist está a poucos cliques."
                action={
                  <ButtonLink href="/migrate" size="sm">
                    Iniciar uma migração
                  </ButtonLink>
                }
                className="border-0 py-10"
              />
            ) : (
              <div className="space-y-0.5">
                {migrations.map((job) => (
                  <MigrationRow key={job.id} job={job} />
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <section aria-labelledby="syncs-heading" className="space-y-4 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 id="syncs-heading" className="text-sm font-semibold">
              Sincronizações ativas
            </h2>
            <Link href="/syncs" className="text-sm text-muted hover:text-foreground">
              Ver todas
            </Link>
          </div>
          {syncs.length === 0 ? (
            <EmptyState
              icon={RefreshCw}
              title="Nenhuma sincronização ainda"
              description="Mantenha uma playlist idêntica nas duas plataformas."
              action={
                <ButtonLink href="/syncs/new" size="sm" variant="outline">
                  Criar uma sincronização
                </ButtonLink>
              }
            />
          ) : (
            syncs.slice(0, 2).map((sync) => <SyncCard key={sync.id} sync={sync} />)
          )}
        </section>
      </div>

      {quota && <QuotaCard usage={quota} />}
    </div>
  );
}
