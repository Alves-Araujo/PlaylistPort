import { NextResponse, type NextRequest } from "next/server";
import { toAppError } from "@/domain/errors";
import { getEnv } from "@/lib/env";
import { beginOAuth, sanitizeReturnTo } from "@/server/auth/oauth-flow";
import { getCurrentUser } from "@/server/auth/session";
import { browserOrigin } from "@/server/http/origin";
import { parsePlatform } from "@/server/http/params";
import { connectSandboxPlatform } from "@/server/services/sandbox-service";

export async function GET(request: NextRequest, { params }: { params: Promise<{ platform: string }> }) {
  const returnTo = sanitizeReturnTo(request.nextUrl.searchParams.get("returnTo"));
  const appOrigin = new URL(getEnv().APP_URL).origin;

  // OAuth state cookies are host-bound: always start the flow on the configured APP_URL host.
  if (browserOrigin(request) !== appOrigin) {
    return NextResponse.redirect(new URL(`${request.nextUrl.pathname}${request.nextUrl.search}`, appOrigin));
  }

  const user = await getCurrentUser();
  try {
    const platform = parsePlatform((await params).platform);
    if (user?.isSandbox) {
      await connectSandboxPlatform(user.id, platform);
      return NextResponse.redirect(new URL(returnTo, appOrigin));
    }
    const authorizationUrl = await beginOAuth(platform, returnTo);
    return NextResponse.redirect(authorizationUrl);
  } catch (error) {
    const target = new URL(user ? "/connections" : "/login", appOrigin);
    target.searchParams.set("error", toAppError(error).userMessage);
    return NextResponse.redirect(target);
  }
}

export const dynamic = "force-dynamic";
