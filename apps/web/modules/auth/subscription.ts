import "server-only";
import { headers } from "next/headers";
import { SafeDomainError } from "@fio/contracts/errors";
import { LicenseError, verifyLicense } from "../../../../packages/licensing/src/license.mjs";

export async function requireInstallationSubscription(organisationId: string) {
  // A subscription lease augments Microsoft/MFA identity; it never replaces it.
  if (process.env.FIO_DISTRIBUTION_MODE !== "desktop_service") return;
  try {
    const requestHeaders = await headers();
    const token = requestHeaders.get("x-fios-license");
    const installationId = requestHeaders.get("x-fios-installation-id");
    if (!token || !installationId || !process.env.FIO_LICENSE_PUBLIC_KEYS_JSON) throw new LicenseError("LICENSE_MISSING");
    verifyLicense(token, {
      publicKeys: JSON.parse(process.env.FIO_LICENSE_PUBLIC_KEYS_JSON) as Record<string, string>,
      organisationId,
      installationId,
    });
  } catch (error) {
    throw new SafeDomainError(403, error instanceof LicenseError ? error.code : "LICENSE_UNAVAILABLE",
      "This installation needs a current FI/OS subscription licence",
      "Renew or activate this computer from the FI/OS subscriber portal");
  }
}
