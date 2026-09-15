import { requireApiUser } from "@/server/auth/session";
import { ok, readJson, withApi } from "@/server/http/api";
import { createSync, createSyncSchema, listSyncs } from "@/server/services/sync-service";

export const GET = withApi(async () => {
  const user = await requireApiUser();
  return ok(await listSyncs(user.id));
});

export const POST = withApi(async (request) => {
  const user = await requireApiUser();
  const input = createSyncSchema().parse(await readJson(request));
  return ok(await createSync(user.id, input), { status: 201 });
});
