export const FIREBASE_SESSION_COOKIE = "fio_session";
export const FIREBASE_SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000;

export function isManagedAuthRequested() {
  return process.env.FIO_AUTH_MODE === "firebase";
}

export function isManagedAuthEnabled() {
  const productionTenantConfigured =
    process.env.NODE_ENV !== "production" ||
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
      process.env.NEXT_PUBLIC_MICROSOFT_TENANT ?? "",
    );
  return Boolean(
    isManagedAuthRequested() &&
      productionTenantConfigured &&
      process.env.FIREBASE_PROJECT_ID &&
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN &&
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID &&
      process.env.FIREBASE_PROJECT_ID === process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID &&
      process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  );
}

export function isDemoAuthAllowed() {
  return (
    !isManagedAuthRequested() &&
    process.env.NODE_ENV !== "production"
  );
}
