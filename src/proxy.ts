import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

const PUBLIC_PAGES = ["/sign-in", "/forgot-password", "/reset-password", "/privacy", "/invite"];

// A convenience, not security: it only looks for a cookie. Every page and action checks the session itself.
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`))) return NextResponse.next();
  if (getSessionCookie(request)) return NextResponse.next();

  const signIn = new URL("/sign-in", request.url);
  if (pathname !== "/") signIn.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(signIn);
}

// API routes answer 401 themselves.
export const config = { matcher: "/((?!api/|_next/static|_next/image|favicon.ico).*)" };
