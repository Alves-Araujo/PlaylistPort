import { requireApiUser } from "@/server/auth/session";
import { ok, withApi } from "@/server/http/api";
import { retryMigration } from "@/server/services/migration-service";

type Context = { params: Promise<{ id: string }> };

export const POST = withApi<Context>(async (_request, { params }) => {
  const user = await requireApiUser();
  return ok(await retryMigration(user.id, (await params).id));
});
