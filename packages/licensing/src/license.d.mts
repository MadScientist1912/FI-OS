export type LicenseClaims = {
  version: 1;
  audience: "fios-installation";
  product: "FI/OS";
  licenseId: string;
  organisationId: string;
  installationId: string;
  issuedAt: number;
  expiresAt: number;
};
export const MAX_LEASE_SECONDS: number;
export class LicenseError extends Error { readonly code: string; constructor(code: string); }
export function issueLicense(claims: LicenseClaims, options: { keyId: string; privateKey: string; now?: number }): string;
export function verifyLicense(token: string, options: { publicKeys: Record<string, string>; organisationId?: string; installationId: string; now?: number }): LicenseClaims;
