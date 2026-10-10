import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { SafeDomainError } from "@fio/contracts/errors";
import { AccessDeniedError, ResourceUnavailableError } from "@fio/permissions";
import {
  AuthenticationRequiredError,
  MembershipUnavailableError,
} from "../auth/access";
import { ZodError } from "zod";

export function correlationId(request: Request) {
  const supplied = request.headers.get("x-correlation-id");
  return supplied?.match(/^[A-Za-z0-9_-]{8,100}$/)
    ? supplied
    : `cor_${randomUUID()}`;
}

export function dataResponse(data: unknown, correlation: string, status = 200) {
  return NextResponse.json(
    { data, correlation_id: correlation },
    {
      status,
      headers: {
        "cache-control": "private, no-store",
        vary: "Cookie",
        "x-correlation-id": correlation,
      },
    },
  );
}

export function requireSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== new URL(request.url).origin)) {
    throw new AccessDeniedError();
  }
}

export function safeErrorResponse(error: unknown, correlation: string) {
  if (error instanceof SafeDomainError) {
    return errorResponse(
      error.status,
      error.code,
      error.message,
      error.recoveryAction,
      correlation,
    );
  }
  if (error instanceof AuthenticationRequiredError) {
    return errorResponse(
      401,
      error.code,
      error.message,
      "Sign in and try again",
      correlation,
    );
  }
  if (error instanceof MembershipUnavailableError) {
    return errorResponse(
      403,
      error.code,
      error.message,
      "Ask an organisation administrator to restore access",
      correlation,
    );
  }
  if (error instanceof ResourceUnavailableError) {
    return errorResponse(
      404,
      error.code,
      error.message,
      "Return to the authorised workspace list",
      correlation,
    );
  }
  if (error instanceof AccessDeniedError) {
    return errorResponse(
      403,
      error.code,
      error.message,
      "Ask an administrator or workspace lead for access",
      correlation,
    );
  }
  if (
    error instanceof SyntaxError ||
    error instanceof TypeError ||
    error instanceof ZodError
  ) {
    return errorResponse(
      400,
      "INVALID_REQUEST",
      "The request could not be accepted",
      "Check the request and try again",
      correlation,
    );
  }
  return errorResponse(
    500,
    "INTERNAL_ERROR",
    "The service could not complete the request",
    "Retry with the correlation ID or contact support",
    correlation,
  );
}

function errorResponse(
  status: number,
  code: string,
  message: string,
  recoveryAction: string,
  correlation: string,
) {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        recovery_action: recoveryAction,
      },
      correlation_id: correlation,
    },
    {
      status,
      headers: {
        "cache-control": "private, no-store",
        vary: "Cookie",
        "x-correlation-id": correlation,
      },
    },
  );
}
