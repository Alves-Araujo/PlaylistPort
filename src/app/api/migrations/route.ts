import { requireApiUser } from "@/server/auth/session";
import { ok, readJson, withApi } from "@/server/http/api";
import { createMigration, createMigrationSchema, listMigrations } from "@/server/services/migration-service";

export const GET = withApi(async () => {
  const user = await requireApiUser();
  return ok(await listMigrations(user.id));
});

export const POST = withApi(async (request) => {
  const user = await requireApiUser();
  const input = createMigrationSchema.parse(await readJson(request));
  return ok(await createMigration(user.id, input), { status: 201 });
});
