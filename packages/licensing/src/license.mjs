import { createPrivateKey, createPublicKey, sign, verify } from "node:crypto";

export const MAX_LEASE_SECONDS = 7 * 24 * 60 * 60;
const id = /^[A-Za-z0-9_-]{3,128}$/;
const fields = ["version", "audience", "product", "licenseId", "organisationId", "installationId", "issuedAt", "expiresAt"];

export class LicenseError extends Error {
  constructor(code) {
    super("A current FI/OS subscription licence is required");
    this.name = "LicenseError";
    this.code = code;
  }
}

function checkClaims(claims, now) {
  if (!claims || Object.keys(claims).length !== fields.length || fields.some((key) => !Object.hasOwn(claims, key)) ||
      claims.version !== 1 || claims.audience !== "fios-installation" || claims.product !== "FI/OS" ||
      ["licenseId", "organisationId", "installationId"].some((key) => typeof claims[key] !== "string" || !id.test(claims[key])) ||
      !Number.isSafeInteger(claims.issuedAt) || !Number.isSafeInteger(claims.expiresAt) ||
      claims.expiresAt <= claims.issuedAt || claims.expiresAt - claims.issuedAt > MAX_LEASE_SECONDS ||
      claims.issuedAt > now + 120) throw new LicenseError("LICENSE_INVALID");
  if (claims.expiresAt <= now) throw new LicenseError("LICENSE_EXPIRED");
}

// Vendor-side only. A private signing key is never included in a client package.
export function issueLicense(claims, { keyId, privateKey, now = Math.floor(Date.now() / 1000) }) {
  checkClaims(claims, now);
  if (!id.test(keyId)) throw new LicenseError("LICENSE_INVALID");
  const key = createPrivateKey(privateKey);
  if (key.asymmetricKeyType !== "ed25519") throw new LicenseError("LICENSE_INVALID");
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const message = `fios1.${keyId}.${payload}`;
  return `${message}.${sign(null, Buffer.from(message), key).toString("base64url")}`;
}

export function verifyLicense(token, { publicKeys, organisationId, installationId, now = Math.floor(Date.now() / 1000) }) {
  try {
    if (typeof token !== "string" || token.length > 8192 || (organisationId !== undefined && !id.test(organisationId)) || !id.test(installationId)) throw new LicenseError("LICENSE_INVALID");
    const parts = token.split(".");
    const [format, keyId, payload, signature] = parts;
    if (parts.length !== 4 || format !== "fios1" || !id.test(keyId ?? "") ||
        !/^[A-Za-z0-9_-]+$/.test(payload ?? "") || !/^[A-Za-z0-9_-]{86}$/.test(signature ?? "") ||
        !Object.hasOwn(publicKeys, keyId)) throw new LicenseError("LICENSE_INVALID");
    const key = createPublicKey(publicKeys[keyId]);
    if (key.asymmetricKeyType !== "ed25519" || !verify(null, Buffer.from(parts.slice(0, 3).join(".")), key, Buffer.from(signature, "base64url"))) throw new LicenseError("LICENSE_INVALID");
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    checkClaims(claims, now);
    if ((organisationId !== undefined && claims.organisationId !== organisationId) || claims.installationId !== installationId) throw new LicenseError("LICENSE_SCOPE_MISMATCH");
    return claims;
  } catch (error) {
    if (error instanceof LicenseError) throw error;
    throw new LicenseError("LICENSE_INVALID");
  }
}
