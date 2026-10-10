# ADR-003: Firebase data services and Microsoft plus TOTP authentication

**Status:** Accepted for the Phase 5/6 pilot foundation  
**Date:** 27 September 2026

## Decision

Use Firebase Authentication with the Microsoft OAuth provider as the first factor. Require a Firebase TOTP second factor before creating the application session. The TOTP enrollment is compatible with Microsoft Authenticator. Verify the Firebase ID token server-side, require `firebase.sign_in_provider` to equal `microsoft.com`, require `firebase.sign_in_second_factor`, and then exchange the token for an eight-hour HTTP-only session cookie.

Use Cloud Firestore as the authoritative store for users, organisation memberships, workspaces, upload and processing metadata, evidence and reviews, Phase 5 assessments, Phase 6 cases and audit events. Browser Firestore and Storage rules deny all access. Next.js route handlers use Firebase Admin with least-privilege IAM and recheck the active user, organisation membership and workspace membership for each request.

Control transactions, supplier fingerprints, proposals, exceptions, decisions and chunked export records also use Firestore. Private source bytes remain behind the storage adapter rather than in Firestore. The web application has no PostgreSQL runtime dependency. `/api/v1/health` reports `configured_unverified` until the complete credentialed journey passes and may report `ready` only when `FIO_FIREBASE_MANAGED_JOURNEY_READY=true` is deliberately set after that smoke test.

## Consequences

- A Microsoft account alone is insufficient; the application requires its own verified TOTP factor.
- The first sign-in enrolls the authenticator and forces a second sign-in so the issued token proves both factors.
- Direct client SDK access to finance records is unavailable, reducing rules complexity and keeping permission checks in one server boundary.
- Firebase Admin bypasses Firestore rules, so deployment IAM, key rotation and server-side tenant checks are mandatory controls.
- Assessment and case writes use Firestore transactions or batches and append safe audit metadata.
- Client finance owners must approve the Phase 5 field template before it expands beyond Revenue and Net profit.
