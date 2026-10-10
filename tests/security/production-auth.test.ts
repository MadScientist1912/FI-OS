import assert from "node:assert/strict";
import test from "node:test";
import { isDemoAuthAllowed, isManagedAuthEnabled } from "../../apps/web/modules/auth/firebase-config";

function withEnv(values: Record<string, string>, check: () => void) {
  const previous = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  Object.assign(process.env, values);
  try { check(); } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("production cannot enable the synthetic role selector with a stale demo flag", () => {
  withEnv({ NODE_ENV: "production", FIO_AUTH_MODE: "demo", FIO_ALLOW_DEMO_AUTH: "true" }, () => {
    assert.equal(isDemoAuthAllowed(), false);
  });
});

test("managed sign-in rejects a browser configuration pointing at another Firebase project", () => {
  const env = {
    FIO_AUTH_MODE: "firebase", FIREBASE_PROJECT_ID: "fios-pilot",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: "another-pilot", NEXT_PUBLIC_FIREBASE_API_KEY: "fixture",
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "fios-pilot.firebaseapp.com", NEXT_PUBLIC_FIREBASE_APP_ID: "fixture",
  };
  withEnv(env, () => assert.equal(isManagedAuthEnabled(), false));
  withEnv({ ...env, NEXT_PUBLIC_FIREBASE_PROJECT_ID: "fios-pilot" }, () => assert.equal(isManagedAuthEnabled(), true));
});

test("production sign-in remains closed until the business tenant is configured", () => {
  const env = {
    NODE_ENV: "production", FIO_AUTH_MODE: "firebase", FIREBASE_PROJECT_ID: "fios-pilot",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: "fios-pilot", NEXT_PUBLIC_FIREBASE_API_KEY: "fixture",
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "fios-pilot.firebaseapp.com", NEXT_PUBLIC_FIREBASE_APP_ID: "fixture",
  };
  for (const tenant of ["", "common", "consumers", "organizations"]) {
    withEnv({ ...env, NEXT_PUBLIC_MICROSOFT_TENANT: tenant }, () => assert.equal(isManagedAuthEnabled(), false));
  }
  withEnv({ ...env, NEXT_PUBLIC_MICROSOFT_TENANT: "11111111-2222-3333-4444-555555555555" }, () => assert.equal(isManagedAuthEnabled(), true));
});
