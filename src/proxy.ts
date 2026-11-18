/**
 * Optimistic route guard: redirects visitors without a session cookie away
 * from app pages before rendering. This is a UX shortcut only. The real
 * check is requireUser() in the (app) layout, pages and server actions,
 * which validates the session against the database.
 */
import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    return NextResponse.redirect(new URL("/sign-in", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/buy-list/:path*", "/items/:path*", "/movers/:path*", "/alerts/:path*"],
};
