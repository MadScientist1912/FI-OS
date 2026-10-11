# FI/OS free-plan setup

Decision recorded: 10 October 2026. The owner requested the free plan.

Later on the same day the owner selected desktop distribution: one app on every
user's computer, Stripe test mode, prices later. See
[desktop subscriptions](DESKTOP_SUBSCRIPTIONS.md). Firebase provisioning is paused
while that delivery model is prepared. The steps below remain the previously
authorized cloud scope; no cloud resource is claimed to exist. Desktop packaging
does not make the shared server, private scanning or storage free to operate.

Use Firebase Spark with no linked Cloud Billing account, no free-trial billing
activation and no Blaze upgrade. The spending decision is £0/month, rather than
an undecided paid budget. `deploy/free-plan.config.json` records this provisioning
scope; it is a plan, not proof that remote resources exist.

## Authorized setup

1. Finish the official Firebase CLI Google authorization using the designated
   owner account. Passwords, verification codes and the authorization code stay
   out of chat. A local sign-in prompt accepts the authorization code with hidden
   entry, invokes the official CLI and leaves credential storage to that CLI.
2. Verify the signed-in account before creating a new project with display name
   `FI/OS`. Choose a unique `fios-...` project ID and record the returned ID.
   Do not add the new configuration to the synthetic preview automatically.
3. Register the web app and record public SDK identifiers. Keep the business
   Microsoft provider pending until the Entra tenant exists. Do not substitute
   personal accounts or enable unapproved providers.
4. Create exactly one default Standard Firestore database in London
   (`europe-west2`). Use the prepared indexes and deny-all browser rules.
   Confirm the database edition/location and deployed rules. Keep TTL, managed
   backups and point-in-time recovery disabled because they require billing.
5. Verify billing remains disabled and the project remains Spark. Limit setup
   verification to small generated records in a clearly identified test scope.
   Never upload the public dataset corpus or client files automatically.
6. The authorized private [MadScientist1912/FI-OS repository](https://github.com/MadScientist1912/FI-OS)
   has been created. Review the source and ignore patterns before publishing;
   credentials, local tooling and deliverables stay outside the source upload.
   The initial source import skips automatic CI execution. Check the GitHub
   Actions included allowance and billing limits before running hosted CI;
   the prepared workflow remains available for that later check.

## Current limits

Firebase's Standard Firestore free allowance includes one database, 1 GiB stored,
50,000 reads/day, 20,000 writes/day, 20,000 deletes/day and 10 GiB outbound transfer
per month. Spark quotas limit availability; the free setup is not a load-tested
client deployment.

Cloud Storage for Firebase requires Blaze. Cloud Run and Firebase App Hosting
also require a billing-enabled project. Therefore the prepared private upload
bucket, hosted application server and ClamAV sidecar cannot be provisioned under
this no-billing instruction. Classic static Hosting does not execute the
application's existing Next.js API routes and server-side access controls.
Do not expose a static imitation as the managed pilot or remove those controls.

Firebase TOTP requires Authentication with Identity Platform. Enabling the
Microsoft provider and TOTP remains a separate identity gate after the business
tenant and named test users are available. The application must continue to deny
managed production access while those requirements are incomplete.

Local synthetic preview and emulator testing remain available. Hosted
upload-to-export, genuine malware scanning, managed backup/restore and hosted load
acceptance remain pending. A future paid pilot requires an explicit new billing
decision before following the paid stages in [production setup](PRODUCTION_SETUP.md).

## Official references

Checked 10 October 2026:

- [Spark and Blaze plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans)
- [Firestore free quota and paid features](https://firebase.google.com/docs/firestore/quotas)
- [Storage billing requirements](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024)
- [Firebase pricing, including App Hosting](https://firebase.google.com/pricing)
- [Firebase TOTP prerequisites](https://firebase.google.com/docs/auth/web/totp-mfa)
