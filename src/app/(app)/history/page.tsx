import { Clock } from "lucide-react";
import type { Metadata } from "next";
import { MigrationRow } from "@/components/app/migration-row";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/feedback";
import type { MigrationJobDto } from "@/lib/api-types";
import { formatDateHeading } from "@/lib/format";
import { requireUser } from "@/server/auth/session";
import { listMigrations } from "@/server/services/migration-service";

export const metadata: Metadata = { title: "Histórico" };

export default async function HistoryPage() {
  const user = await requireUser();
  const migrations = await listMigrations(user.id, 200);

  const groups = new Map<string, MigrationJobDto[]>();
  for (const job of migrations) {
    const key = formatDateHeading(job.createdAt);
    groups.set(key, [...(groups.get(key) ?? []), job]);
  }

  return (
    <div className="space-y-8">
      <PageHeader title="Histórico" description="Todas as migrações que você executou, das mais recentes para as mais antigas." />
      {migrations.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="Nada por aqui ainda"
          description="Migrações concluídas e em andamento aparecerão aqui."
          action={<ButtonLink href="/migrate">Iniciar uma migração</ButtonLink>}
        />
      ) : (
        <div className="space-y-8">
          {[...groups.entries()].map(([date, jobs]) => (
            <section key={date} aria-labelledby={`date-${date}`}>
              <h2 id={`date-${date}`} className="mb-2 px-1 text-xs font-medium tracking-wide text-muted uppercase">
                {date}
              </h2>
              <div className="space-y-0.5 rounded-2xl border border-border bg-surface p-1.5">
                {jobs.map((job) => (
                  <MigrationRow key={job.id} job={job} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
