import type { Metadata } from "next";
import { SyncWizard } from "@/components/sync/sync-wizard";
import { PageHeader } from "@/components/ui/feedback";
import { isPlatform } from "@/domain/platform";
import { getEnv } from "@/lib/env";
import { requireUser } from "@/server/auth/session";
import { getPlatformsForUser } from "@/server/services/connection-service";

export const metadata: Metadata = { title: "Nova sincronização" };

export default async function NewSyncPage({ searchParams }: { searchParams: Promise<{ platformA?: string; playlistA?: string }> }) {
  const [params, user] = await Promise.all([searchParams, requireUser()]);
  const platforms = await getPlatformsForUser(user);
  const env = getEnv();
  const platformA = params.platformA && isPlatform(params.platformA) ? params.platformA : null;

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader title="Nova sincronização" description="Mantenha duas playlists idênticas entre plataformas." />
      <SyncWizard
        platforms={platforms}
        initialPlatformA={platformA}
        initialPlaylistA={platformA ? (params.playlistA ?? null) : null}
        minInterval={env.SYNC_MIN_INTERVAL_MINUTES}
        defaultInterval={env.SYNC_DEFAULT_INTERVAL_MINUTES}
      />
    </div>
  );
}
