import { requireApiUser } from "@/server/auth/session";
import { ok, withApi } from "@/server/http/api";
import { getMigration } from "@/server/services/migration-service";

type Context = { params: Promise<{ id: string }> };

export const GET = withApi<Context>(async (_request, { params }) => {
  const user = await requireApiUser();
  return ok(await getMigration(user.id, (await params).id));
});
