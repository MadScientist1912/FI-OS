import { createPublicKey } from "node:crypto";

const publicKeys = [
  "NEXT_PUBLIC_FIREBASE_API_KEY",
  "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
  "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
  "NEXT_PUBLIC_FIREBASE_APP_ID",
  "NEXT_PUBLIC_MICROSOFT_TENANT",
];

export { publicKeys };

// This validates configuration, never cloud connectivity or hosted acceptance.
// Diagnostic output contains variable names and codes, never their values.
export function validateProductionConfig(env, builtConfig) {
  const issues = [];
  const add = (variable, code, message) => issues.push({ variable, code, message });
  const present = (name) => typeof env[name] === "string" && env[name].trim().length > 0;
  const placeholder = (value) => /replace|your-|<|>|change-me/i.test(value ?? "");
  const required = (name) => {
    if (!present(name) || placeholder(env[name])) {
      add(name, "REQUIRED", "Set a real deployment value through the approved configuration store");
      return false;
    }
    return true;
  };

  for (const [name, expected] of Object.entries({
    NODE_ENV: "production",
    FIO_AUTH_MODE: "firebase",
    FIO_ALLOW_DEMO_AUTH: "false",
    FIO_STORAGE_MODE: "firebase",
    FIO_ALLOW_LOCAL_STORAGE: "false",
  })) {
    if (env[name] !== expected) add(name, "UNSAFE_MODE", `Must be ${expected} for the managed deployment`);
  }
  if (required("FIREBASE_PROJECT_ID") &&
      (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(env.FIREBASE_PROJECT_ID) || env.FIREBASE_PROJECT_ID.startsWith("demo-"))) {
    add("FIREBASE_PROJECT_ID", "INVALID_PROJECT", "Use a real Firebase project identifier");
  }
  for (const name of publicKeys) required(name);
  if (present("NEXT_PUBLIC_FIREBASE_PROJECT_ID") && env.FIREBASE_PROJECT_ID !== env.NEXT_PUBLIC_FIREBASE_PROJECT_ID) {
    add("NEXT_PUBLIC_FIREBASE_PROJECT_ID", "PROJECT_MISMATCH", "Browser and server must target the same project");
  }
  if (present("NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN") && !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN)) {
    add("NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN", "INVALID_DOMAIN", "Use the approved Firebase authentication hostname without a URL path");
  }
  if (present("NEXT_PUBLIC_FIREBASE_APP_ID") && !/^1:\d+:web:[a-f0-9]+$/i.test(env.NEXT_PUBLIC_FIREBASE_APP_ID)) {
    add("NEXT_PUBLIC_FIREBASE_APP_ID", "INVALID_APP_ID", "Use the Firebase web app identifier");
  }
  if (present("NEXT_PUBLIC_MICROSOFT_TENANT") && !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(env.NEXT_PUBLIC_MICROSOFT_TENANT)) {
    add("NEXT_PUBLIC_MICROSOFT_TENANT", "BUSINESS_TENANT_REQUIRED", "Use the agreed business Entra tenant GUID");
  }
  if (required("FIREBASE_STORAGE_BUCKET") && !/^[a-z0-9][a-z0-9.-]{1,220}[a-z0-9]$/.test(env.FIREBASE_STORAGE_BUCKET)) {
    add("FIREBASE_STORAGE_BUCKET", "INVALID_BUCKET", "Use the private bucket name, without a URL or path");
  }
  if (required("FIO_CLAMAV_HOST")) {
    const host = env.FIO_CLAMAV_HOST;
    const privateHost = host === "127.0.0.1" || host === "localhost" || host === "::1" ||
      /\.(internal|local)$/.test(host) ||
      /^10\.(?:\d{1,3}\.){2}\d{1,3}$/.test(host) ||
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(host);
    if (!privateHost) add("FIO_CLAMAV_HOST", "PRIVATE_SCANNER_REQUIRED", "Use the loopback sidecar or an approved private-network host");
  }
  if (!/^\d+$/.test(env.FIO_CLAMAV_PORT ?? "") || Number(env.FIO_CLAMAV_PORT) < 1 || Number(env.FIO_CLAMAV_PORT) > 65535) {
    add("FIO_CLAMAV_PORT", "INVALID_PORT", "Set a TCP port between 1 and 65535");
  }
  if (required("FIO_SUPPLIER_FINGERPRINT_KEY") && env.FIO_SUPPLIER_FINGERPRINT_KEY.length < 32) {
    add("FIO_SUPPLIER_FINGERPRINT_KEY", "WEAK_SECRET", "Use a stable random secret of at least 32 characters");
  }
  for (const name of ["FIRESTORE_EMULATOR_HOST", "FIREBASE_AUTH_EMULATOR_HOST", "FIREBASE_STORAGE_EMULATOR_HOST", "STORAGE_EMULATOR_HOST"]) {
    if (present(name)) add(name, "EMULATOR_FORBIDDEN", "Remove emulator routing from the managed deployment");
  }
  if (present("FIO_DISTRIBUTION_MODE") && !["managed_web", "desktop_service"].includes(env.FIO_DISTRIBUTION_MODE)) {
    add("FIO_DISTRIBUTION_MODE", "INVALID_DELIVERY_MODE", "Choose the configured managed-web or desktop-service delivery channel");
  }
  if (env.FIO_DISTRIBUTION_MODE === "desktop_service") {
    try {
      if ((env.FIO_LICENSE_PUBLIC_KEYS_JSON ?? "").length > 8192) throw new Error("Invalid key set");
      const keys = JSON.parse(env.FIO_LICENSE_PUBLIC_KEYS_JSON ?? "");
      const entries = Object.entries(keys);
      if (entries.length < 1 || entries.length > 8 || entries.some(([keyId, value]) => !/^[A-Za-z0-9_-]{3,128}$/.test(keyId) ||
        typeof value !== "string" || !value.startsWith("-----BEGIN PUBLIC KEY-----") || createPublicKey(value).asymmetricKeyType !== "ed25519")) throw new Error("Invalid key set");
    } catch {
      add("FIO_LICENSE_PUBLIC_KEYS_JSON", "PUBLIC_VERIFICATION_KEY_REQUIRED", "Configure only the vendor's Ed25519 public verification keys for desktop subscriptions");
    }
  }
  for (const name of ["FIREBASE_PRIVATE_KEY", "FIREBASE_CLIENT_EMAIL", "GOOGLE_APPLICATION_CREDENTIALS"]) {
    if (present(name)) add(name, "WORKLOAD_IDENTITY_REQUIRED", "Use the Cloud Run service identity instead of a downloaded credential file");
  }
  if (!["false", "true"].includes(env.FIO_FIREBASE_MANAGED_JOURNEY_READY)) {
    add("FIO_FIREBASE_MANAGED_JOURNEY_READY", "EXPLICIT_ACCEPTANCE_REQUIRED", "Set false until the hosted acceptance record is signed off");
  }
  if (builtConfig) {
    for (const name of publicKeys) {
      if (builtConfig[name] !== env[name]) add(name, "BUILD_CONFIG_MISMATCH", "Rebuild the image with the same browser configuration used at runtime");
    }
  }
  return { configured: issues.length === 0, scope: "configuration_only", hostedJourney: "not_verified_by_this_check", issues };
}
