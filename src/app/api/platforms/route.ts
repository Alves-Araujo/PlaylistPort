import { getCurrentUser } from "@/server/auth/session";
import { ok, withApi } from "@/server/http/api";
import { getPlatformsForUser } from "@/server/services/connection-service";

export const GET = withApi(async () => {
  const user = await getCurrentUser();
  return ok(await getPlatformsForUser(user));
});
