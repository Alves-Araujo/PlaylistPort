import type { NextRequest } from "next/server";
import { getEnv } from "@/lib/env";

/**
 * The origin the browser actually used. `request.nextUrl.origin` can differ from it (the dev
 * server reports "localhost" even when bound to 127.0.0.1), and cookies are host-bound, so
 * redirects after setting a cookie must stay on this origin.
 */
export function browserOrigin(request: NextRequest): string {
  const appUrl = new URL(getEnv().APP_URL);
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!host) return appUrl.origin;
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? appUrl.protocol.replace(":", "");
  return `${proto}://${host}`;
}
