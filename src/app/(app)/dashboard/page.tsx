import { ArrowRight, Plus, RefreshCw, Workflow } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { MigrationRow } from "@/components/app/migration-row";
import { PlatformConnectionCard } from "@/components/app/platform-connection-card";
import { QuotaCard } from "@/components/app/quota-card";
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

export const metadata: Metadata = { title: "Dashboard" };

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
        title={`Welcome back, ${user.name.split(" ")[0]}`}
        description="Move playlists between platforms and keep them in sync."
        actions={
          <>
            <ButtonLink href="/syncs/new" variant="outline">
              <RefreshCw /> New sync
            </ButtonLink>
            <ButtonLink href="/migrate">
              <Plus /> New migration
            </ButtonLink>
          </>
        }
      />

      <section aria-labelledby="platforms-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="platforms-heading" className="text-sm font-semibold">
            Connected Platforms
          </h2>
          <Link href="/connections" className="text-sm text-muted hover:text-foreground">
            Manage
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {available.map((platform) => (
            <PlatformConnectionCard key={platform.id} platform={platform} />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>Coming soon:</span>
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
              <p className="font-medium">Connect both platforms to start</p>
              <p className="text-sm text-muted">A migration needs a source and a destination account.</p>
            </div>
            <ButtonLink href="/connections" variant="outline">
              Go to connections <ArrowRight />
            </ButtonLink>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Recent migrations</CardTitle>
            <Link href="/history" className="text-sm text-muted hover:text-foreground">
              View all
            </Link>
          </CardHeader>
          <CardContent className="px-2 pt-3 sm:px-3">
            {migrations.length === 0 ? (
              <EmptyState
                icon={Workflow}
                title="No migrations yet"
                description="Your first playlist is a couple of clicks away."
                action={
                  <ButtonLink href="/migrate" size="sm">
                    Start a migration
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
              Active syncs
            </h2>
            <Link href="/syncs" className="text-sm text-muted hover:text-foreground">
              View all
            </Link>
          </div>
          {syncs.length === 0 ? (
            <EmptyState
              icon={RefreshCw}
              title="No syncs yet"
              description="Keep a playlist identical on both platforms."
              action={
                <ButtonLink href="/syncs/new" size="sm" variant="outline">
                  Create a sync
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
