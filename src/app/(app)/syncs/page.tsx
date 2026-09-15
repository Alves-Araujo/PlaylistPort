import { Plus, RefreshCw } from "lucide-react";
import type { Metadata } from "next";
import { SyncCard } from "@/components/app/sync-card";
import { ButtonLink } from "@/components/ui/button";
import { Alert, EmptyState, PageHeader } from "@/components/ui/feedback";
import { formatInterval } from "@/lib/format";
import { getEnv } from "@/lib/env";
import { requireUser } from "@/server/auth/session";
import { listSyncs } from "@/server/services/sync-service";

export const metadata: Metadata = { title: "My Syncs" };

export default async function SyncsPage() {
  const user = await requireUser();
  const syncs = await listSyncs(user.id);

  return (
    <div className="space-y-8">
      <PageHeader
        title="My Syncs"
        description="Playlists kept identical across platforms."
        actions={
          <ButtonLink href="/syncs/new">
            <Plus /> New sync
          </ButtonLink>
        }
      />
      <Alert tone="info">
        Platforms don&apos;t notify apps about playlist changes, so TuneBridge checks each sync on a schedule (minimum{" "}
        {formatInterval(getEnv().SYNC_MIN_INTERVAL_MINUTES).toLowerCase()}).
      </Alert>
      {syncs.length === 0 ? (
        <EmptyState
          icon={RefreshCw}
          title="No syncs yet"
          description="Link a playlist on one platform with a playlist on another."
          action={<ButtonLink href="/syncs/new">Create your first sync</ButtonLink>}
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
