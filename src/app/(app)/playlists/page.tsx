import { Plug } from "lucide-react";
import type { Metadata } from "next";
import { PlaylistBrowser } from "@/components/playlists/playlist-browser";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/feedback";
import { requireUser } from "@/server/auth/session";
import { getPlatformsForUser } from "@/server/services/connection-service";

export const metadata: Metadata = { title: "Minhas playlists" };

export default async function PlaylistsPage() {
  const user = await requireUser();
  const platforms = await getPlatformsForUser(user);
  const connected = platforms.filter((p) => p.connection?.status === "ACTIVE").map((p) => p.id);

  return (
    <div className="space-y-8">
      <PageHeader title="Minhas playlists" description="Veja as playlists das suas plataformas conectadas e migre ou sincronize." />
      {connected.length === 0 ? (
        <EmptyState
          icon={Plug}
          title="Nenhuma plataforma conectada"
          description="Conecte o Spotify ou o YouTube Music para ver suas playlists."
          action={<ButtonLink href="/connections">Conectar uma plataforma</ButtonLink>}
        />
      ) : (
        <PlaylistBrowser platforms={connected} />
      )}
    </div>
  );
}
