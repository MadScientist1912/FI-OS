import { getFirebaseAuth } from "@fio/cloud/admin";
import {
  FIREBASE_SESSION_COOKIE,
  FIREBASE_SESSION_MAX_AGE_MS,
} from "@web/modules/auth/firebase-config";
import {
  correlationId,
  requireSameOrigin,
  safeErrorResponse,
} from "@web/modules/api/responses";
import { NextResponse } from "next/server";
import { z } from "zod";
import { AuthenticationRequiredError } from "@web/modules/auth/access";
import { isManagedAuthEnabled } from "@web/modules/auth/firebase-config";

const requestSchema = z.object({ idToken: z.string().min(100).max(20_000) });

export async function POST(request: Request) {
  const correlation = correlationId(request);
  try {
    requireSameOrigin(request);
    if (!isManagedAuthEnabled()) throw new AuthenticationRequiredError();
    const { idToken } = requestSchema.parse(await request.json());
    const auth = getFirebaseAuth();
    const token = await auth
      .verifyIdToken(idToken, true)
      .catch(() => {
        throw new AuthenticationRequiredError();
      });
    const signedInRecently = Date.now() / 1000 - token.auth_time < 5 * 60;
    if (
      token.firebase.sign_in_provider !== "microsoft.com" ||
      token.firebase.sign_in_second_factor !== "totp" ||
      !signedInRecently
    ) {
      return NextResponse.json(
        {
          error: {
            code: "TWO_FACTOR_REQUIRED",
            message: "Microsoft sign-in and a fresh second-factor challenge are required",
            recovery_action: "Sign in again and complete the authenticator code challenge",
          },
          correlation_id: correlation,
        },
        { status: 401, headers: { "cache-control": "no-store" } },
      );
    }

    const sessionCookie = await auth.createSessionCookie(idToken, {
      expiresIn: FIREBASE_SESSION_MAX_AGE_MS,
    });
    const response = NextResponse.json(
      { data: { authenticated: true }, correlation_id: correlation },
      { headers: { "cache-control": "private, no-store" } },
    );
    response.cookies.set(FIREBASE_SESSION_COOKIE, sessionCookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: FIREBASE_SESSION_MAX_AGE_MS / 1000,
    });
    return response;
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
