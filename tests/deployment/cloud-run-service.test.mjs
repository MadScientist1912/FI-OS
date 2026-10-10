import assert from "node:assert/strict";
import test from "node:test";
import { cloudRunService } from "../../deploy/cloud-run-service.mjs";

function fixture() {
  return {
    projectId: "fios-pilot-12345", region: "europe-west2", budgetMonthlyGbp: 100,
    webImage: `europe-west2-docker.pkg.dev/fios-pilot-12345/fios/web@sha256:${"a".repeat(64)}`,
    clamavImage: `clamav/clamav@sha256:${"b".repeat(64)}`,
    firebase: { apiKey: "generated-public-fixture", authDomain: "fios-pilot-12345.firebaseapp.com", appId: "1:123:web:abcdef", storageBucket: "fios-pilot-12345.firebasestorage.app" },
    microsoftTenantId: "11111111-2222-3333-4444-555555555555",
    fingerprintSecretName: "fios-supplier-fingerprint", fingerprintSecretVersion: "1",
  };
}

test("Cloud Run manifest keeps the scanner off the ingress port and uses a secret reference", () => {
  const service = cloudRunService(fixture());
  const template = service.spec.template;
  const [web, scanner] = template.spec.containers;
  assert.deepEqual(web.ports, [{ containerPort: 8080 }]);
  assert.equal(scanner.ports, undefined);
  assert.equal(web.env.find((item) => item.name === "FIO_CLAMAV_HOST").value, "127.0.0.1");
  assert.equal(web.env.find((item) => item.name === "FIO_SUPPLIER_FINGERPRINT_KEY").value, undefined);
  assert.deepEqual(web.env.find((item) => item.name === "FIO_SUPPLIER_FINGERPRINT_KEY").valueFrom, { secretKeyRef: { name: "fios-supplier-fingerprint", key: "1" } });
  assert.equal(template.metadata.annotations["autoscaling.knative.dev/maxScale"], "1");
  assert.equal(web.env.find((item) => item.name === "FIO_FIREBASE_MANAGED_JOURNEY_READY").value, "false");
});

test("rendering blocks an undecided budget, other regions, mutable images and absent tenant", () => {
  for (const changes of [
    { budgetMonthlyGbp: null }, { region: "us-central1" }, { webImage: "web:latest" },
    { clamavImage: "clamav/clamav:stable" }, { microsoftTenantId: null },
    { fingerprintSecretVersion: "latest" },
  ]) assert.throws(() => cloudRunService({ ...fixture(), ...changes }));
});
