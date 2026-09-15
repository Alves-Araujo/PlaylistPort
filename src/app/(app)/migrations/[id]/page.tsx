import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MigrationMonitor } from "@/components/migration/migration-monitor";
import { isAppError } from "@/domain/errors";
import { requireUser } from "@/server/auth/session";
import { getMigration } from "@/server/services/migration-service";

export const metadata: Metadata = { title: "Migração" };

export default async function MigrationPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, requireUser()]);
  const detail = await getMigration(user.id, id).catch((error: unknown) => {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <nav aria-label="Navegação estrutural" className="text-sm text-muted">
        <Link href="/history" className="hover:text-foreground">
          Histórico
        </Link>
        <span aria-hidden> / </span>
        <span className="text-foreground">{detail.job.sourcePlaylistName}</span>
      </nav>
      <MigrationMonitor initial={detail} />
    </div>
  );
}
