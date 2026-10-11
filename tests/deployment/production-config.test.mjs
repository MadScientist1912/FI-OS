import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPairSync } from "node:crypto";
import { validateProductionConfig } from "../../deploy/production-config.mjs";

function valid() {
  return {
    NODE_ENV: "production", FIO_AUTH_MODE: "firebase", FIO_ALLOW_DEMO_AUTH: "false",
    FIO_ALLOW_LOCAL_STORAGE: "false", FIO_STORAGE_MODE: "firebase",
    FIO_FIREBASE_MANAGED_JOURNEY_READY: "false", FIREBASE_PROJECT_ID: "fios-pilot-12345",
    FIREBASE_STORAGE_BUCKET: "fios-pilot-12345.firebasestorage.app",
    NEXT_PUBLIC_FIREBASE_API_KEY: "AIzaSyGeneratedConfigurationFixture",
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "fios-pilot-12345.firebaseapp.com",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: "fios-pilot-12345",
    NEXT_PUBLIC_FIREBASE_APP_ID: "1:123456789:web:abcdef123456",
    NEXT_PUBLIC_MICROSOFT_TENANT: "11111111-2222-3333-4444-555555555555",
    FIO_CLAMAV_HOST: "127.0.0.1", FIO_CLAMAV_PORT: "3310",
    FIO_SUPPLIER_FINGERPRINT_KEY: "generated-test-only-fingerprint-key-1234567890",
  };
}

test("desktop service preflight requires public Ed25519 verification keys", () => {
  const keys = generateKeyPairSync("ed25519");
  const env = { ...valid(), FIO_DISTRIBUTION_MODE: "desktop_service" };
  assert.equal(validateProductionConfig(env).configured, false);
  const publicPem = keys.publicKey.export({ type: "spki", format: "pem" });
  assert.equal(validateProductionConfig({ ...env, FIO_LICENSE_PUBLIC_KEYS_JSON: JSON.stringify({ "vendor-key": publicPem }) }).configured, true);
  const privatePem = keys.privateKey.export({ type: "pkcs8", format: "pem" });
  const rejected = validateProductionConfig({ ...env, FIO_LICENSE_PUBLIC_KEYS_JSON: JSON.stringify({ "vendor-key": privatePem }) });
  assert.equal(rejected.configured, false);
  assert.ok(!JSON.stringify(rejected).includes(privatePem));
});

test("complete production configuration passes without claiming hosted acceptance", () => {
  const result = validateProductionConfig(valid());
  assert.equal(result.configured, true);
  assert.equal(result.hostedJourney, "not_verified_by_this_check");
});

test("production configuration rejects demo access, emulators, personal tenant and local storage", () => {
  for (const [variable, value] of [
    ["FIO_ALLOW_DEMO_AUTH", "true"], ["FIO_AUTH_MODE", "demo"], ["FIO_STORAGE_MODE", "local"],
    ["FIO_ALLOW_LOCAL_STORAGE", "true"], ["FIRESTORE_EMULATOR_HOST", "127.0.0.1:8080"],
    ["FIREBASE_AUTH_EMULATOR_HOST", "127.0.0.1:9099"], ["NEXT_PUBLIC_MICROSOFT_TENANT", "common"],
    ["FIREBASE_PRIVATE_KEY", "secret-fixture-do-not-print"],
  ]) {
    const env = { ...valid(), [variable]: value };
    const result = validateProductionConfig(env);
    assert.equal(result.configured, false, variable);
    assert.ok(result.issues.some((issue) => issue.variable === variable));
    assert.ok(!JSON.stringify(result).includes("secret-fixture-do-not-print"));
  }
});

test("missing scanner, public scanner and bad scanner ports block startup", () => {
  for (const changes of [
    { FIO_CLAMAV_HOST: "" }, { FIO_CLAMAV_HOST: "scanner.example.com" },
    { FIO_CLAMAV_PORT: "65536" }, { FIO_CLAMAV_PORT: "NaN" },
  ]) assert.equal(validateProductionConfig({ ...valid(), ...changes }).configured, false);
});

test("project mismatch, placeholders and weak fingerprint keys block startup", () => {
  for (const changes of [
    { NEXT_PUBLIC_FIREBASE_PROJECT_ID: "different-pilot" },
    { FIREBASE_STORAGE_BUCKET: "replace-with-private-bucket" },
    { FIO_SUPPLIER_FINGERPRINT_KEY: "short" },
    { FIREBASE_PROJECT_ID: "demo-fios-test", NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-fios-test" },
  ]) assert.equal(validateProductionConfig({ ...valid(), ...changes }).configured, false);
});

test("an image built for another Firebase project or Microsoft tenant is rejected", () => {
  const env = valid();
  for (const changes of [
    { NEXT_PUBLIC_FIREBASE_PROJECT_ID: "other-pilot" },
    { NEXT_PUBLIC_MICROSOFT_TENANT: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" },
  ]) {
    const result = validateProductionConfig(env, { ...env, ...changes });
    assert.equal(result.configured, false);
    assert.ok(result.issues.some((issue) => issue.code === "BUILD_CONFIG_MISMATCH"));
  }
});
