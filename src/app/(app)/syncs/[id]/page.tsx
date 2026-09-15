import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SyncManager } from "@/components/sync/sync-manager";
import { isAppError } from "@/domain/errors";
import { getEnv } from "@/lib/env";
import { requireUser } from "@/server/auth/session";
import { getSyncDetail } from "@/server/services/sync-service";

export const metadata: Metadata = { title: "Gerenciar sincronização" };

export default async function SyncPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, requireUser()]);
  const detail = await getSyncDetail(user.id, id).catch((error: unknown) => {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  });

  return (
    <div className="space-y-6">
      <nav aria-label="Navegação estrutural" className="text-sm text-muted">
        <Link href="/syncs" className="hover:text-foreground">
          Minhas sincronizações
        </Link>
        <span aria-hidden> / </span>
        <span className="text-foreground">{detail.sync.name}</span>
      </nav>
      <SyncManager initial={detail} minInterval={getEnv().SYNC_MIN_INTERVAL_MINUTES} />
    </div>
  );
}
