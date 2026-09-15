import { requireApiUser } from "@/server/auth/session";
import { ok, withApi } from "@/server/http/api";
import { getYouTubeQuotaUsage } from "@/server/services/account-service";

/** Project-wide YouTube quota usage for today (shared by all users). */
export const GET = withApi(async () => {
  await requireApiUser();
  return ok({ youtube: await getYouTubeQuotaUsage() });
});
