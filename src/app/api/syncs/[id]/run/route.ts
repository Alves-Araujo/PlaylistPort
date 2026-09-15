import { requireApiUser } from "@/server/auth/session";
import { ok, withApi } from "@/server/http/api";
import { runSyncNow } from "@/server/services/sync-service";

type Context = { params: Promise<{ id: string }> };

export const POST = withApi<Context>(async (_request, { params }) => {
  const user = await requireApiUser();
  await runSyncNow(user.id, (await params).id);
  return ok({ queued: true }, { status: 202 });
});
