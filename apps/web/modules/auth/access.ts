import "server-only";

import { createHash } from "node:crypto";
import type { AuthenticatedPrincipal } from "@fio/contracts/identity";
import { organisationRoles } from "@fio/contracts/identity";
import { getFirebaseAuth, getFirebaseDatabase } from "@fio/cloud/admin";
import { cookies } from "next/headers";
import { FIREBASE_SESSION_COOKIE } from "./firebase-config";
import { requireInstallationSubscription } from "./subscription";

export class AuthenticationRequiredError extends Error {
  readonly code = "AUTHENTICATION_REQUIRED";

  constructor() {
    super("Sign in is required");
    this.name = "AuthenticationRequiredError";
  }
}

export class MembershipUnavailableError extends Error {
  readonly code = "MEMBERSHIP_UNAVAILABLE";

  constructor() {
    super("No active organisation membership is available");
    this.name = "MembershipUnavailableError";
  }
}

export async function requireCurrentPrincipal(): Promise<AuthenticatedPrincipal> {
  const principal = await requireCurrentIdentity();
  await requireInstallationSubscription(principal.organisationId);
  return principal;
}

// The subscriber portal needs verified identity even before a licence is bought.
// Product APIs exclusively use requireCurrentPrincipal above.
export async function requireCurrentIdentity(): Promise<AuthenticatedPrincipal> {
  const sessionCookie = (await cookies()).get(FIREBASE_SESSION_COOKIE)?.value;
  if (!sessionCookie) throw new AuthenticationRequiredError();

  let token;
  try {
    token = await getFirebaseAuth().verifySessionCookie(sessionCookie, true);
  } catch {
    throw new AuthenticationRequiredError();
  }
  if (
    token.firebase.sign_in_provider !== "microsoft.com" ||
    token.firebase.sign_in_second_factor !== "totp"
  ) {
    throw new AuthenticationRequiredError();
  }

  const db = getFirebaseDatabase();
  const userSnapshot = await db.collection("users").doc(token.uid).get();
  const user = userSnapshot.data();
  const organisationId = stringValue(user?.primaryOrganisationId);
  if (!userSnapshot.exists || user?.status !== "active" || !organisationId) {
    throw new MembershipUnavailableError();
  }

  const [membershipSnapshot, organisationSnapshot] = await Promise.all([
    db.collection("memberships").doc(`${organisationId}_${token.uid}`).get(),
    db.collection("organisations").doc(organisationId).get(),
  ]);
  const membership = membershipSnapshot.data();
  const organisation = organisationSnapshot.data();
  const role = stringValue(membership?.role);
  if (
    membership?.status !== "active" ||
    membership?.organisationId !== organisationId ||
    membership?.userId !== token.uid ||
    !organisationRoles.includes(role as (typeof organisationRoles)[number]) ||
    organisation?.status !== "active"
  ) {
    throw new MembershipUnavailableError();
  }

  const principal: AuthenticatedPrincipal = {
    userId: token.uid,
    providerSubject: token.uid,
    email: stringValue(user?.email) || token.email || "",
    displayName: stringValue(user?.displayName) || token.name || token.email || "User",
    organisationId,
    organisationName: stringValue(organisation?.name),
    organisationRole: role as AuthenticatedPrincipal["organisationRole"],
  };


  const auditId = createHash("sha256")
    .update(`${token.uid}:${token.iat}`)
    .digest("hex")
    .slice(0, 32);
  await db.collection("auditEvents").doc(`login_${auditId}`).create({
    organisationId,
    actorUserId: token.uid,
    action: "identity.login",
    subjectType: "user",
    subjectId: token.uid,
    safeMetadata: {
      provider: "microsoft.com",
      secondFactor: token.firebase.sign_in_second_factor,
    },
    occurredAt: new Date(token.iat * 1000).toISOString(),
  }).catch((error: unknown) => {
    if (!String(error).includes("ALREADY_EXISTS")) throw error;
  });
  return principal;
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value : "";
}
