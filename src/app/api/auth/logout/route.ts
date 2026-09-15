import { NextResponse, type NextRequest } from "next/server";
import { destroySession } from "@/server/auth/session";
import { browserOrigin } from "@/server/http/origin";

export async function POST(request: NextRequest) {
  await destroySession();
  return NextResponse.redirect(new URL("/", browserOrigin(request)), 303);
}
