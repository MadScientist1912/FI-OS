import "server-only";

import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const APP_NAME = "finance-integrity-os";

function privateKey() {
  return process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
}

export function getFirebaseAdminApp() {
  const existing = getApps().find((app) => app.name === APP_NAME);
  if (existing) return existing;

  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error("FIREBASE_PROJECT_ID is required");

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const key = privateKey();
  const credential =
    clientEmail && key
      ? cert({ projectId, clientEmail, privateKey: key })
      : applicationDefault();

  return initializeApp({ projectId, credential }, APP_NAME);
}

export function getFirebaseAuth() {
  return getAuth(getFirebaseAdminApp());
}

export function getFirebaseDatabase() {
  return getFirestore(getFirebaseAdminApp());
}
