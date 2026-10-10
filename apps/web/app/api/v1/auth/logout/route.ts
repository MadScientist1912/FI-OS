import { getFirebaseAuth } from "@fio/cloud/admin";
import { FIREBASE_SESSION_COOKIE } from "@web/modules/auth/firebase-config";
import {
  correlationId,
  requireSameOrigin,
  safeErrorResponse,
} from "@web/modules/api/responses";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  const correlation = correlationId(request);
  try {
    requireSameOrigin(request);
    const existing = request.headers
      .get("cookie")
      ?.split(";")
      .map((entry) => entry.trim())
      .find((entry) => entry.startsWith(`${FIREBASE_SESSION_COOKIE}=`))
      ?.slice(FIREBASE_SESSION_COOKIE.length + 1);
    if (existing) {
      const token = await getFirebaseAuth()
        .verifySessionCookie(decodeURIComponent(existing))
        .catch(() => null);
      if (token) await getFirebaseAuth().revokeRefreshTokens(token.uid);
    }
    const response = NextResponse.json(
      { data: { authenticated: false }, correlation_id: correlation },
      { headers: { "cache-control": "private, no-store" } },
    );
    response.cookies.set(FIREBASE_SESSION_COOKIE, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return response;
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
