import { requireApiUser } from "@/server/auth/session";
import { ok, withApi } from "@/server/http/api";
import { parsePlatform } from "@/server/http/params";
import { listPlaylists } from "@/server/services/playlist-service";

export const GET = withApi(async (request) => {
  const user = await requireApiUser();
  const platform = parsePlatform(request.nextUrl.searchParams.get("platform"));
  return ok(await listPlaylists(user.id, platform));
});
