import { Plus, RefreshCw } from "lucide-react";
import type { Metadata } from "next";
import { SyncCard } from "@/components/app/sync-card";
import { ButtonLink } from "@/components/ui/button";
import { Alert, EmptyState, PageHeader } from "@/components/ui/feedback";
import { getEnv } from "@/lib/env";
import { formatInterval } from "@/lib/format";
import { requireUser } from "@/server/auth/session";
import { listSyncs } from "@/server/services/sync-service";

export const metadata: Metadata = { title: "Minhas sincronizações" };

export default async function SyncsPage() {
  const user = await requireUser();
  const syncs = await listSyncs(user.id);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Minhas sincronizações"
        description="Playlists mantidas idênticas entre plataformas."
        actions={
          <ButtonLink href="/syncs/new">
            <Plus /> Nova sincronização
          </ButtonLink>
        }
      />
      <Alert tone="info">
        As plataformas não avisam os apps quando uma playlist muda, então o PlaylistPort verifica cada sincronização periodicamente (no mínimo{" "}
        {formatInterval(getEnv().SYNC_MIN_INTERVAL_MINUTES).toLowerCase()}).
      </Alert>
      {syncs.length === 0 ? (
        <EmptyState
          icon={RefreshCw}
          title="Nenhuma sincronização ainda"
          description="Vincule uma playlist de uma plataforma a uma playlist de outra."
          action={<ButtonLink href="/syncs/new">Criar sua primeira sincronização</ButtonLink>}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {syncs.map((sync) => (
            <SyncCard key={sync.id} sync={sync} />
          ))}
        </div>
      )}
    </div>
  );
}
