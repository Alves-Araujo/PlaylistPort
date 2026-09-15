import { Clock } from "lucide-react";
import type { Metadata } from "next";
import { MigrationRow } from "@/components/app/migration-row";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/feedback";
import type { MigrationJobDto } from "@/lib/api-types";
import { formatDateHeading } from "@/lib/format";
import { requireUser } from "@/server/auth/session";
import { listMigrations } from "@/server/services/migration-service";

export const metadata: Metadata = { title: "History" };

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
      <PageHeader title="History" description="Every migration you've run, newest first." />
      {migrations.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="Nothing here yet"
          description="Completed and in-progress migrations will be listed here."
          action={<ButtonLink href="/migrate">Start a migration</ButtonLink>}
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
