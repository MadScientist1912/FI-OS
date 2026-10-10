import { validateProductionConfig } from "./production-config.mjs";

// Generate a reviewable manifest only; this module never contacts Google Cloud.
export function cloudRunService(config) {
  if (config.region !== "europe-west2") throw new Error("The agreed regional resources must use europe-west2");
  if (!Number.isFinite(config.budgetMonthlyGbp) || config.budgetMonthlyGbp <= 0) throw new Error("A monthly budget must be agreed before rendering a deployment");
  const digest = /^[a-zA-Z0-9./_-]+@sha256:[a-f0-9]{64}$/;
  if (!digest.test(config.webImage ?? "") || !digest.test(config.clamavImage ?? "")) throw new Error("Both container images must use reviewed immutable sha256 digests");
  if (!config.webImage.startsWith(`europe-west2-docker.pkg.dev/${config.projectId}/`)) throw new Error("The application image must be in this project's London registry");
  if (!/^[a-zA-Z0-9_-]{1,255}$/.test(config.fingerprintSecretName ?? "") || !/^[1-9]\d*$/.test(config.fingerprintSecretVersion ?? "")) throw new Error("Supply an explicit fingerprint secret name and immutable version");
  const environment = {
    NODE_ENV: "production", FIO_AUTH_MODE: "firebase", FIO_ALLOW_DEMO_AUTH: "false",
    FIO_STORAGE_MODE: "firebase", FIO_ALLOW_LOCAL_STORAGE: "false",
    FIO_FIREBASE_MANAGED_JOURNEY_READY: "false", FIREBASE_PROJECT_ID: config.projectId,
    FIREBASE_STORAGE_BUCKET: config.firebase?.storageBucket,
    NEXT_PUBLIC_FIREBASE_API_KEY: config.firebase?.apiKey,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: config.firebase?.authDomain,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: config.projectId,
    NEXT_PUBLIC_FIREBASE_APP_ID: config.firebase?.appId,
    NEXT_PUBLIC_MICROSOFT_TENANT: config.microsoftTenantId,
    FIO_CLAMAV_HOST: "127.0.0.1", FIO_CLAMAV_PORT: "3310", FIO_MAX_UPLOAD_BYTES: "10485760",
  };
  const validation = validateProductionConfig({
    ...environment,
    // Only the shape of the reference is checked here. The secret's actual
    // existence, access, randomness and value are verified at deployment/startup.
    FIO_SUPPLIER_FINGERPRINT_KEY: "referenced-secret-is-verified-separately-at-startup",
  });
  if (!validation.configured) throw new Error(`Configuration incomplete: ${validation.issues.map((issue) => issue.variable).join(", ")}`);
  return {
    apiVersion: "serving.knative.dev/v1", kind: "Service",
    metadata: { name: "fios-pilot", annotations: { "run.googleapis.com/ingress": "all" } },
    spec: {
      template: {
        metadata: {
          annotations: {
            "autoscaling.knative.dev/minScale": "0", "autoscaling.knative.dev/maxScale": "1",
            "run.googleapis.com/cpu-throttling": "false",
            "run.googleapis.com/container-dependencies": JSON.stringify({ web: ["clamav"] }),
          },
        },
        spec: {
          serviceAccountName: `fios-runtime@${config.projectId}.iam.gserviceaccount.com`,
          containerConcurrency: 4, timeoutSeconds: 300,
          containers: [
            {
              name: "web", image: config.webImage, ports: [{ containerPort: 8080 }],
              resources: { limits: { cpu: "1000m", memory: "1Gi" } },
              env: [
                ...Object.entries(environment).map(([name, value]) => ({ name, value })),
                { name: "FIO_SUPPLIER_FINGERPRINT_KEY", valueFrom: { secretKeyRef: { name: config.fingerprintSecretName, key: String(config.fingerprintSecretVersion) } } },
              ],
              startupProbe: { httpGet: { path: "/api/v1/health/live", port: 8080 }, timeoutSeconds: 3, periodSeconds: 5, failureThreshold: 48 },
              livenessProbe: { httpGet: { path: "/api/v1/health/live", port: 8080 }, timeoutSeconds: 3, periodSeconds: 30, failureThreshold: 3 },
            },
            {
              name: "clamav", image: config.clamavImage,
              resources: { limits: { cpu: "1000m", memory: "3Gi" } },
              startupProbe: { tcpSocket: { port: 3310 }, timeoutSeconds: 3, periodSeconds: 5, failureThreshold: 48 },
            },
          ],
        },
      },
    },
  };
}
