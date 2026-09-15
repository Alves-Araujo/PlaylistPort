import { NextResponse, type NextRequest } from "next/server";
import { toAppError } from "@/domain/errors";
import { createSession } from "@/server/auth/session";
import { browserOrigin } from "@/server/http/origin";
import { getOrCreateSandboxUser } from "@/server/services/sandbox-service";

/** Local development only: signs in as the sandbox user (both simulated platforms connected). */
export async function POST(request: NextRequest) {
  const origin = browserOrigin(request);
  try {
    const userId = await getOrCreateSandboxUser();
    await createSession(userId);
    return NextResponse.redirect(new URL("/dashboard", origin), 303);
  } catch (error) {
    const target = new URL("/login", origin);
    target.searchParams.set("error", toAppError(error).userMessage);
    return NextResponse.redirect(target, 303);
  }
}
