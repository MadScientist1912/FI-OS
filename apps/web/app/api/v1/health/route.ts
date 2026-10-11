import { getFirebaseDatabase } from "@fio/cloud/admin";
import { PRODUCT_NAME } from "@web/modules/product";
import {
  isManagedAuthEnabled,
  isDemoAuthAllowed,
} from "@web/modules/auth/firebase-config";

export async function GET() {
  let readiness = isDemoAuthAllowed() ? "demo" : "not_configured";
  const managedJourneyReady = process.env.FIO_FIREBASE_MANAGED_JOURNEY_READY === "true";
  if (isManagedAuthEnabled()) {
    try {
      await getFirebaseDatabase().collection("organisations").limit(1).get();
      readiness = managedJourneyReady ? "ready" : "configured_unverified";
    } catch {
      readiness = "degraded";
    }
  }
  return Response.json(
    {
      data: {
        status: "ok",
        service: "finance-integrity-os",
        product: PRODUCT_NAME,
        stage: "phase_7_8_pilot",
        database: "firebase_firestore",
        authentication: "microsoft_with_required_totp",
        readiness,
        firebase_data_services: "all_product_records",
        database_migration: "complete",
        managed_journey_smoke_test: readiness === "ready" ? "passed" : "required",
        delivery: process.env.FIO_DISTRIBUTION_MODE === "desktop_service" ? "desktop_with_online_service" : "managed_web",
        subscription_enforcement: process.env.FIO_DISTRIBUTION_MODE === "desktop_service" ? "signed_installation_lease" : "not_enabled",
      },
      correlation_id: crypto.randomUUID(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
