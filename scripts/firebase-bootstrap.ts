import { applicationDefault, cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

const projectId = required("FIREBASE_PROJECT_ID");
const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
const app = initializeApp({
  projectId,
  credential:
    clientEmail && privateKey
      ? cert({ projectId, clientEmail, privateKey })
      : applicationDefault(),
});
const auth = getAuth(app);
const db = getFirestore(app);

const email = required("BOOTSTRAP_ADMIN_EMAIL").toLowerCase();
const organisationId = process.env.BOOTSTRAP_ORGANISATION_ID ?? "org_pilot_001";
const organisationName = process.env.BOOTSTRAP_ORGANISATION_NAME ?? "Pilot organisation";
const user = await auth.getUserByEmail(email);
const timestamp = new Date().toISOString();
const batch = db.batch();

batch.set(db.collection("organisations").doc(organisationId), {
  name: organisationName,
  status: "active",
  createdAt: timestamp,
  updatedAt: timestamp,
}, { merge: true });
batch.set(db.collection("users").doc(user.uid), {
  email,
  displayName: user.displayName ?? email.split("@")[0],
  primaryOrganisationId: organisationId,
  status: "active",
  identityProvider: "microsoft.com",
  updatedAt: timestamp,
}, { merge: true });
batch.set(db.collection("memberships").doc(`${organisationId}_${user.uid}`), {
  organisationId,
  userId: user.uid,
  role: "admin",
  status: "active",
  updatedAt: timestamp,
}, { merge: true });

if (process.env.BOOTSTRAP_DEMO_WORKSPACE === "true") {
  const workspaceId = "wsp_pilot_001";
  const root = `organisations/${organisationId}/workspaces/${workspaceId}`;
  batch.set(db.doc(root), {
    organisationId,
    clientName: "Pilot Client Ltd",
    clientReference: "PILOT-001",
    reportingPeriodEnd: "2026-03-31",
    retentionPolicyCode: "pilot_90_days",
    ownerUserId: user.uid,
    createdBy: user.uid,
    status: "active",
    version: 1,
    counters: { sourceFiles: 1, openProcessingJobs: 0, evidenceItems: 2, unreviewedEvidence: 0 },
    createdAt: timestamp,
    updatedAt: timestamp,
  }, { merge: true });
  batch.set(db.collection("workspaceMemberships").doc(`${workspaceId}_${user.uid}`), {
    organisationId,
    workspaceId,
    userId: user.uid,
    role: "lead",
    status: "active",
    createdAt: timestamp,
  }, { merge: true });
  batch.set(db.doc(`${root}/evidenceItems/EV-203`), {
    organisationId,
    workspaceId,
    sourceFileId: "file_pilot_statement",
    label: "Revenue",
    amountMinor: "48000000",
    currency: "GBP",
    confidence: 0.98,
    sourceLocation: { sheet: "P&L", row: 12, column: "FY26" },
    reviewStatus: "accepted",
    updatedAt: timestamp,
  }, { merge: true });
  batch.set(db.doc(`${root}/evidenceItems/EV-204`), {
    organisationId,
    workspaceId,
    sourceFileId: "file_pilot_statement",
    label: "Net profit",
    amountMinor: "4260000",
    currency: "GBP",
    confidence: 0.97,
    sourceLocation: { sheet: "P&L", row: 28, column: "FY26" },
    reviewStatus: "accepted",
    updatedAt: timestamp,
  }, { merge: true });
}

await batch.commit();
console.log(`Bootstrapped ${email} as admin of ${organisationId}.`);
