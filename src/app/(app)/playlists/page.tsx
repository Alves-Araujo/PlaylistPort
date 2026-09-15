import { Plug } from "lucide-react";
import type { Metadata } from "next";
import { PlaylistBrowser } from "@/components/playlists/playlist-browser";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/feedback";
import { requireUser } from "@/server/auth/session";
import { getPlatformsForUser } from "@/server/services/connection-service";

export const metadata: Metadata = { title: "My Playlists" };

export default async function PlaylistsPage() {
  const user = await requireUser();
  const platforms = await getPlatformsForUser(user);
  const connected = platforms.filter((p) => p.connection?.status === "ACTIVE").map((p) => p.id);

  return (
    <div className="space-y-8">
      <PageHeader title="My Playlists" description="Browse playlists on your connected platforms and move or sync them." />
      {connected.length === 0 ? (
        <EmptyState
          icon={Plug}
          title="No platforms connected"
          description="Connect Spotify or YouTube Music to see your playlists."
          action={<ButtonLink href="/connections">Connect a platform</ButtonLink>}
        />
      ) : (
        <PlaylistBrowser platforms={connected} />
      )}
    </div>
  );
}
