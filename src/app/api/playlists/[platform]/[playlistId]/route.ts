import { requireApiUser } from "@/server/auth/session";
import { ok, withApi } from "@/server/http/api";
import { parsePlatform } from "@/server/http/params";
import { getPlaylistDetail } from "@/server/services/playlist-service";

type Context = { params: Promise<{ platform: string; playlistId: string }> };

export const GET = withApi<Context>(async (_request, { params }) => {
  const user = await requireApiUser();
  const { platform, playlistId } = await params;
  return ok(await getPlaylistDetail(user.id, parsePlatform(platform), playlistId));
});
