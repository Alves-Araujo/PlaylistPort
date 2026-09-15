import { destroySession, requireApiUser } from "@/server/auth/session";
import { ok, withApi } from "@/server/http/api";
import { deleteAccount } from "@/server/services/account-service";

/** Deletes the account: revokes grants, removes all platform data and the user record. */
export const DELETE = withApi(async () => {
  const user = await requireApiUser();
  await deleteAccount(user.id);
  await destroySession();
  return ok({ deleted: true });
});
