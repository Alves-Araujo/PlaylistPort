import { z } from "zod";
import { requireApiUser } from "@/server/auth/session";
import { ok, readJson, withApi } from "@/server/http/api";
import { parsePlatform } from "@/server/http/params";
import { simulateSandboxChange } from "@/server/services/sandbox-service";

const schema = z.object({ platform: z.string(), playlistId: z.string().min(1) });

/** Local development only: simulates a user adding/removing a track directly on the platform. */
export const POST = withApi(async (request) => {
  const user = await requireApiUser();
  const input = schema.parse(await readJson(request));
  return ok(await simulateSandboxChange(user.id, parsePlatform(input.platform), input.playlistId));
});
