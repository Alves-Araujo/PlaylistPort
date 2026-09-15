import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "tb_session";

/**
 * Optimistic check only (cookie presence). Real authorization happens in pages and route
 * handlers, which validate the session against the database.
 */
export function proxy(request: NextRequest) {
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();
  const login = new URL("/login", request.url);
  login.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/playlists/:path*",
    "/connections/:path*",
    "/syncs/:path*",
    "/history/:path*",
    "/settings/:path*",
    "/migrate/:path*",
    "/migrations/:path*",
  ],
};
