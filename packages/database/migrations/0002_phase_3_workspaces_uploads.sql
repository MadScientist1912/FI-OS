BEGIN;

ALTER TABLE workspaces
  ADD COLUMN owner_user_id text REFERENCES users(id) ON DELETE RESTRICT,
  ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  ADD COLUMN archived_at timestamptz;

UPDATE workspaces SET owner_user_id = created_by WHERE owner_user_id IS NULL;
ALTER TABLE workspaces ALTER COLUMN owner_user_id SET NOT NULL;

CREATE TABLE source_files (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  workspace_id text NOT NULL,
  evidence_type text NOT NULL CHECK (evidence_type IN (
    'bank_transactions', 'general_ledger', 'supplier_master',
    'financial_statements', 'supporting_document'
  )),
  file_name text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 180),
  file_extension text NOT NULL CHECK (file_extension IN ('csv', 'xlsx', 'pdf')),
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  checksum_sha256 text NOT NULL CHECK (checksum_sha256 ~ '^[a-f0-9]{64}$'),
  storage_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'awaiting_upload' CHECK (status IN (
    'awaiting_upload', 'uploaded', 'queued', 'processing', 'needs_input',
    'completed', 'warning', 'failed', 'deleted'
  )),
  malware_status text NOT NULL DEFAULT 'pending' CHECK (malware_status IN (
    'pending', 'clear', 'rejected', 'error'
  )),
  scanner_version text,
  upload_token_hash text NOT NULL,
  upload_expires_at timestamptz NOT NULL,
  uploaded_at timestamptz,
  created_by text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organisation_id, workspace_id)
    REFERENCES workspaces(organisation_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX source_files_active_checksum
  ON source_files(organisation_id, workspace_id, checksum_sha256)
  WHERE status NOT IN ('failed', 'deleted');
CREATE INDEX source_files_workspace_created
  ON source_files(organisation_id, workspace_id, created_at DESC);

CREATE TABLE processing_jobs (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  workspace_id text NOT NULL,
  source_file_id text NOT NULL REFERENCES source_files(id) ON DELETE RESTRICT,
  job_type text NOT NULL DEFAULT 'validate_and_ingest'
    CHECK (job_type IN ('validate_and_ingest')),
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN (
    'waiting', 'validating', 'processing', 'needs_input', 'completed',
    'warning', 'failed', 'deleted'
  )),
  stage text NOT NULL DEFAULT 'queued',
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 10),
  progress_percent integer NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  lease_owner text,
  lease_expires_at timestamptz,
  safe_error_code text,
  recovery_action text,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  FOREIGN KEY (organisation_id, workspace_id)
    REFERENCES workspaces(organisation_id, id) ON DELETE RESTRICT,
  UNIQUE (organisation_id, source_file_id)
);

CREATE INDEX processing_jobs_workspace_status
  ON processing_jobs(organisation_id, workspace_id, status, created_at DESC);

ALTER TABLE source_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE source_files FORCE ROW LEVEL SECURITY;
ALTER TABLE processing_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE processing_jobs FORCE ROW LEVEL SECURITY;

CREATE POLICY source_files_tenant_isolation ON source_files
  USING (organisation_id = nullif(current_setting('app.organisation_id', true), ''))
  WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), ''));

CREATE POLICY processing_jobs_tenant_isolation ON processing_jobs
  USING (organisation_id = nullif(current_setting('app.organisation_id', true), ''))
  WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), ''));

INSERT INTO schema_migrations(version) VALUES ('0002_phase_3_workspaces_uploads');

COMMIT;
