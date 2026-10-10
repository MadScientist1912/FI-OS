import { readFile, writeFile } from "node:fs/promises";
import { getFirebaseDatabase } from "@fio/cloud/admin";
import {
  backupWorkspace,
  purgeExpiredWorkspace,
  restoreWorkspace,
} from "@fio/cloud/maintenance";
import { getPrivateStorage } from "@fio/storage";
import type { AuthenticatedPrincipal } from "@fio/contracts/identity";

// Explicit CLI only; do not import into web routes or expose a maintenance API.
const [operation, organisationId, workspaceId, operatorId, filePath] =
  process.argv.slice(2);
if (
  !["backup", "purge", "restore"].includes(operation ?? "") ||
  !organisationId ||
  !workspaceId ||
  !operatorId ||
  (operation !== "purge" && !filePath)
)
  throw new Error(
    "Usage: workspace-maintenance.ts backup|purge|restore ORG_ID WORKSPACE_ID ADMIN_UID [BACKUP_PATH]",
  );
if (process.env.FIO_MAINTENANCE_MODE !== "offline")
  throw new Error(
    "Stop all web and worker processes before setting FIO_MAINTENANCE_MODE=offline",
  );
const db = getFirebaseDatabase();
async function main() {
  const [member, user, org] = await Promise.all([
    db.doc(`memberships/${organisationId}_${operatorId}`).get(),
    db.doc(`users/${operatorId}`).get(),
    db.doc(`organisations/${organisationId}`).get(),
  ]);
  if (
    member.data()?.role !== "admin" ||
    member.data()?.status !== "active" ||
    member.data()?.organisationId !== organisationId ||
    user.data()?.status !== "active" ||
    org.data()?.status !== "active"
  )
    throw new Error("An active organisation administrator is required");
  const principal: AuthenticatedPrincipal = {
    userId: operatorId!,
    organisationId: organisationId!,
    organisationRole: "admin",
    organisationName: String(org.data()?.name),
    providerSubject: operatorId!,
    displayName: String(user.data()?.displayName),
    email: String(user.data()?.email ?? ""),
  };
  const storage = getPrivateStorage();
  const encoded = process.env.FIO_BACKUP_KEY_HEX ?? "";
  if (operation !== "purge" && !/^[a-f0-9]{64}$/i.test(encoded))
    throw new Error(
      "FIO_BACKUP_KEY_HEX must be a separately stored 32-byte encryption key",
    );
  const key = Buffer.from(encoded, "hex");
  if (operation === "backup") {
    const bytes = await backupWorkspace(principal, workspaceId!, storage, key);
    await writeFile(filePath!, bytes, { flag: "wx", mode: 0o600 });
    console.log(
      JSON.stringify({ operation, workspaceId, encryptedBytes: bytes.length }),
    );
  }
  if (operation === "purge")
    console.log(
      JSON.stringify(
        await purgeExpiredWorkspace(
          principal,
          workspaceId!,
          storage,
          crypto.randomUUID(),
        ),
      ),
    );
  if (operation === "restore")
    console.log(
      JSON.stringify(
        await restoreWorkspace(
          principal,
          workspaceId!,
          storage,
          key,
          await readFile(filePath!),
          crypto.randomUUID(),
        ),
      ),
    );
}
main()
  .finally(() => db.terminate())
  .catch(() => {
    console.error(
      "Maintenance failed. The operation did not complete; keep the application offline and follow the recovery runbook. No source data is printed.",
    );
    process.exitCode = 1;
  });
