import { requireApiUser } from "@/server/auth/session";
import { ok, readJson, withApi } from "@/server/http/api";
import { resolveItemSchema, resolveMigrationItem } from "@/server/services/migration-service";

type Context = { params: Promise<{ id: string; itemId: string }> };

/** Resolves a track that needs review: confirm a candidate, paste a link, or skip. */
export const PATCH = withApi<Context>(async (request, { params }) => {
  const user = await requireApiUser();
  const { id, itemId } = await params;
  const decision = resolveItemSchema.parse(await readJson(request));
  return ok(await resolveMigrationItem(user.id, id, itemId, decision));
});
