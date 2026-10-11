# FI/OS local production verification

Recorded: 10 October 2026.

The later desktop/subscription pivot has its own current verification receipt:
[desktop verification](DESKTOP_VERIFICATION.md). The checks below record the
earlier managed-backend preparation and remain useful background; they do not
imply a commercial desktop release or an enabled Stripe account.

The product display name is FI/OS. The optimized standalone Next.js build
compiled successfully from the final source into `apps/web/.next-production`.
The live development preview was visually checked with the FI/OS sidebar
wordmark and browser title. The Microsoft Authenticator issuer for new
enrollments is also FI/OS; no live enrollment has been performed.

## Executed local checks

| Check | Result | Scope |
| --- | --- | --- |
| ESLint and TypeScript | Passed | Source/static validation |
| Source-only TypeScript | Passed | Fresh staged source, existing installed dependencies, no generated Next.js builds |
| Regression and security | 48 passed | Includes production demo denial, project mismatch and required business-tenant configuration |
| Deployment configuration | 7 passed | Rejects missing budget/tenant, mutable image versions, emulators, mismatched build configuration and unsafe storage/scanner settings |
| Firestore and scanner protocol | 13 passed | Loopback demo emulator, generated principals, public-data fixtures with documented adaptations, protocol scanner fixture |
| Browser regression | 75 passed, 1 expected skip | Desktop and mobile synthetic UI, automated accessibility and access rejection |
| Final optimized build | Passed | Standalone production output |
| Fresh production dependency audit | Passed, zero reported vulnerabilities | npm audit --omit=dev; 256 production dependencies, checked 10 October 2026 |
| Compiled server boundary | Passed on ports 3109 and 3110 | Normal unconfigured managed mode and deliberately stale demo/readiness flags |

The first complete browser run had 74 passes, one expected skip and one test
timeout while compiling multiple previously cold API routes under concurrent
build/test load. That exact failed Chromium test passed on an isolated rerun in
22.8 seconds; no assertion or timeout setting was weakened.

Both compiled-server checks verified FI/OS branding, process liveness, baseline
browser protections, unauthenticated export rejection, foreign-origin session
rejection, blocked unconfigured login, a production landing without a synthetic
entry action, and protected dashboard redirection. The second run set
`FIO_AUTH_MODE=demo`, `FIO_ALLOW_DEMO_AUTH=true` and
`FIO_FIREBASE_MANAGED_JOURNEY_READY=true`: access still stayed closed and the
health endpoint did not claim a passed managed journey.

The Docker Desktop CLI accepted a start request, but the subsequent engine check
failed because the Linux-engine pipe was unavailable. The OCI image and real
ClamAV container were therefore **not built or tested** here. The Dockerfile
and Cloud Run renderer are prepared; their actual Linux execution remains a
deployment gate. The renderer tests establish manifest behavior, not platform
acceptance or scanner effectiveness.

## External state and remaining gates

- The Firebase plugin is installed and CLI 15.33.0 was verified. Google
  authorization remains pending. **No new project, Firestore instance or Storage
  bucket has been created.** Installation alone does not establish account access.
- The private [MadScientist1912/FI-OS repository](https://github.com/MadScientist1912/FI-OS)
  was created and initialized. Its private visibility, owner and connector write
  permissions were verified. GitHub CI execution and hosted deployment remain
  separate acceptance checks; no CI result is claimed here.
- The owner selected UK/London resources and Google Cloud hosting. The monthly
  owner subsequently selected the free Spark plan (£0/month). No billing account was linked and no paid resources were
  provisioned. Regional resource placement does not establish UK-only handling
  by global identity services.
- The business Entra tenant will be established when a client is ready. Its
  single-tenant registration, provider secret, initial administrator and role
  test users are not configured. No personal-account fallback was introduced.
- Hosted login, private IAM, genuine malware rejection/outages, upload-to-export,
  infrastructure backup/restore and hosted load have not been tested. The local
  scanner tests use a protocol fixture; local user principals are generated.
- The prepared GitHub verification workflow includes a production dependency
  audit. A fresh local audit now reports zero production vulnerabilities.
  This receipt does not replace an audit at the future deployment date.

Follow [production setup](PRODUCTION_SETUP.md) in the requested order. Complete
the hosted acceptance record with measured results and named reviewers before
enabling the readiness flag or admitting client data.

The latest free-only decision is recorded in [free-plan setup](FREE_PLAN_SETUP.md).
The Firebase plugin is now installed and the latest CLI (15.33.0) was verified;
Google authorization remains pending. Installation alone does not create a
project or establish authenticated access. The no-billing instruction defers
Storage, Cloud Run, managed backups and TTL provisioning.
