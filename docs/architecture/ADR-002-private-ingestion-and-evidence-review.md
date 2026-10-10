# ADR-002: Private ingestion and append-only evidence review

Date: 13 September 2026  
Status: Approved for Phase 3  
Owner: Product engineering

## Context

Phase 3 must accept approved financial files without public URLs, expose durable
processing status, preserve source lineage and let authorised humans correct or
decide evidence without erasing prior values. Development must remain local
first and use synthetic data before the production storage and malware services
are selected.

## Decision

Use a two-step upload protocol. A workspace-scoped request records immutable file
metadata, SHA-256 checksum, private object key, a hashed upload token and a
15-minute expiry. The transfer endpoint authenticates before record lookup,
matches the token, size, content type, checksum and file signature, runs the
local threat guard, and writes through `PrivateStorageAdapter`. Completion queues
one PostgreSQL-backed processing job per source file.

The local adapter stores files outside the public application tree, rejects
paths outside its configured root and writes owner-only files. It fails closed
under `NODE_ENV=production` unless a controlled operator explicitly permits
single-host local storage. The interface is the boundary for a later
S3-compatible production adapter; the application never returns a permanent
public file URL.

Store extracted facts in tenant and workspace scoped evidence items. Each item
keeps its original and normalised value, optional currency, structured source
location, extraction method/version, confidence, latest review state and an
optimistic version. Reviewer actions write a separate append-only evidence
review before changing the current item. Corrections update the reviewed value
while retaining the original and previous normalised value in history. Material
workspace, upload, job and evidence actions also append safe audit metadata.

## Consequences

- Active duplicate checksums are rejected; a failed integrity upload can be
  registered again after the user corrects the problem.
- Job creation is durable, idempotent and visible, but Phase 3 does not run
  Phase 4 transaction or control logic.
- Reviewer and lead workspace roles can decide evidence. Auditors retain a
  read-only view.
- A live customer deployment needs an encrypted persistent store, tested
  backup/restore, and a managed malware scanner. Multi-host deployments need an
  S3-compatible adapter.
- Review rationale and financial values stay out of general audit metadata and
  server logs; authorised evidence endpoints return them with `private,
  no-store` responses.

## Verification

Tests apply all migrations in PostgreSQL-compatible PGlite, switch to a
restricted application role, and verify tenant isolation for files, jobs and
evidence. They exercise size/type/signature/checksum rejection, the antivirus
test marker, duplicate recovery, job retry rules, evidence version conflicts,
original-value preservation and immutable review history. Desktop and mobile
browser projects cover intake, safe errors, recovery, read-only roles and API
authentication order.
