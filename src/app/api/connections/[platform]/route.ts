import { requireApiUser } from "@/server/auth/session";
import { ok, withApi } from "@/server/http/api";
import { parsePlatform } from "@/server/http/params";
import { disconnectPlatform } from "@/server/services/connection-service";

type Context = { params: Promise<{ platform: string }> };

export const DELETE = withApi<Context>(async (_request, { params }) => {
  const user = await requireApiUser();
  const platform = parsePlatform((await params).platform);
  return ok(await disconnectPlatform(user.id, platform));
});
