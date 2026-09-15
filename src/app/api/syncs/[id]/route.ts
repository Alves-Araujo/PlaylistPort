import { requireApiUser } from "@/server/auth/session";
import { ok, readJson, withApi } from "@/server/http/api";
import { deleteSync, getSyncDetail, updateSync, updateSyncSchema } from "@/server/services/sync-service";

type Context = { params: Promise<{ id: string }> };

export const GET = withApi<Context>(async (_request, { params }) => {
  const user = await requireApiUser();
  return ok(await getSyncDetail(user.id, (await params).id));
});

export const PATCH = withApi<Context>(async (request, { params }) => {
  const user = await requireApiUser();
  const patch = updateSyncSchema().parse(await readJson(request));
  return ok(await updateSync(user.id, (await params).id, patch));
});

export const DELETE = withApi<Context>(async (_request, { params }) => {
  const user = await requireApiUser();
  await deleteSync(user.id, (await params).id);
  return ok({ deleted: true });
});
