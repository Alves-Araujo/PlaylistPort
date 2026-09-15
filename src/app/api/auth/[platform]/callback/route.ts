import { NextResponse, type NextRequest } from "next/server";
import { toAppError } from "@/domain/errors";
import { getEnv } from "@/lib/env";
import { completeOAuth } from "@/server/auth/oauth-flow";
import { getCurrentUser } from "@/server/auth/session";
import { parsePlatform } from "@/server/http/params";

export async function GET(request: NextRequest, { params }: { params: Promise<{ platform: string }> }) {
  const appOrigin = new URL(getEnv().APP_URL).origin;
  const search = request.nextUrl.searchParams;
  try {
    const platform = parsePlatform((await params).platform);
    const { returnTo } = await completeOAuth(platform, {
      code: search.get("code"),
      state: search.get("state"),
      error: search.get("error"),
    });
    return NextResponse.redirect(new URL(returnTo, appOrigin));
  } catch (error) {
    const user = await getCurrentUser();
    const target = new URL(user ? "/connections" : "/login", appOrigin);
    target.searchParams.set("error", toAppError(error).userMessage);
    return NextResponse.redirect(target);
  }
}

export const dynamic = "force-dynamic";
