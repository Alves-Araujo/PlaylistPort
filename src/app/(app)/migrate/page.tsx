import type { Metadata } from "next";
import { MigrationWizard } from "@/components/migration/migration-wizard";
import { PageHeader } from "@/components/ui/feedback";
import { isPlatform } from "@/domain/platform";
import { requireUser } from "@/server/auth/session";
import { getPlatformsForUser } from "@/server/services/connection-service";

export const metadata: Metadata = { title: "New migration" };

export default async function MigratePage({ searchParams }: { searchParams: Promise<{ source?: string; playlist?: string }> }) {
  const [params, user] = await Promise.all([searchParams, requireUser()]);
  const platforms = await getPlatformsForUser(user);
  const source = params.source && isPlatform(params.source) ? params.source : null;

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader title="New migration" description="Copy a playlist from one platform to another." />
      <MigrationWizard platforms={platforms} initialSource={source} initialPlaylistId={source ? (params.playlist ?? null) : null} isSandbox={user.isSandbox} />
    </div>
  );
}
