import "server-only";
import { createHash } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import type { AuthenticatedPrincipal } from "@fio/contracts/identity";
import { SafeDomainError } from "@fio/contracts/errors";
import { getFirebaseDatabase } from "./admin";

const budgets = { upload: 30, process: 30, export: 30 } as const;
export async function consumeRequestBudget(
  principal: AuthenticatedPrincipal,
  operation: keyof typeof budgets,
) {
  const db = getFirebaseDatabase();
  const id = createHash("sha256")
    .update(`${principal.organisationId}:${principal.userId}:${operation}`)
    .digest("hex");
  const ref = db.doc(`requestBudgets/${id}`);
  const window = Math.floor(Date.now() / 60_000);
  await db.runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    const row = snapshot.data();
    const count = row?.window === window ? Number(row.count) : 0;
    if (count >= budgets[operation])
      throw new SafeDomainError(
        429,
        "RATE_LIMITED",
        "Too many requests for this operation",
        "Wait one minute before retrying",
      );
    tx.set(ref, {
      window,
      count: count + 1,
      expiresAt: Timestamp.fromMillis((window + 2) * 60_000),
    });
  });
}
