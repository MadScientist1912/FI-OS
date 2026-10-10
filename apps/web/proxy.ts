import { type NextRequest, NextResponse } from "next/server";
import {
  FIREBASE_SESSION_COOKIE,
  isDemoAuthAllowed,
  isManagedAuthEnabled,
} from "./modules/auth/firebase-config";

const protectedPages = ["/dashboard", "/workspaces", "/administration"];

export async function proxy(request: NextRequest) {
  const managed = isManagedAuthEnabled();
  if (!managed) {
    if (
      !isDemoAuthAllowed() &&
      protectedPages.some((path) =>
        new URL(request.url).pathname.startsWith(path),
      )
    ) {
      return NextResponse.redirect(
        new URL("/login?reason=configuration", request.url),
      );
    }
    return NextResponse.next();
  }

  const pathname = new URL(request.url).pathname;
  if (
    protectedPages.some((path) => pathname.startsWith(path)) &&
    !request.cookies.has(FIREBASE_SESSION_COOKIE)
  ) {
    const returnTo = `${pathname}${new URL(request.url).search}`;
    return NextResponse.redirect(
      new URL(
        `/login?returnTo=${encodeURIComponent(returnTo)}`,
        request.url,
      ),
    );
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)",
  ],
};
