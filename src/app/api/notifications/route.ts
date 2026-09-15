import { z } from "zod";
import { requireApiUser } from "@/server/auth/session";
import { ok, readJson, withApi } from "@/server/http/api";
import { listNotifications, markNotificationsRead } from "@/server/services/account-service";

export const GET = withApi(async () => {
  const user = await requireApiUser();
  return ok(await listNotifications(user.id));
});

const markReadSchema = z.object({ ids: z.array(z.string()).max(100).optional() });

/** Marks notifications as read (all when `ids` is omitted). */
export const POST = withApi(async (request) => {
  const user = await requireApiUser();
  const { ids } = markReadSchema.parse(await readJson(request));
  await markNotificationsRead(user.id, ids);
  return ok({ updated: true });
});
