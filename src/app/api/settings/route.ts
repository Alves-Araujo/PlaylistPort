import { requireApiUser } from "@/server/auth/session";
import { ok, readJson, withApi } from "@/server/http/api";
import { getAiStatus, settingsSchema, updateSettings } from "@/server/services/account-service";

export const GET = withApi(async () => {
  const user = await requireApiUser();
  return ok({ user, ai: getAiStatus() });
});

export const PATCH = withApi(async (request) => {
  const user = await requireApiUser();
  await updateSettings(user.id, settingsSchema.parse(await readJson(request)));
  return ok({ updated: true });
});
