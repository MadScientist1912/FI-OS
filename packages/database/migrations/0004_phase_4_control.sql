BEGIN;

CREATE TABLE control_runs (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  workspace_id text NOT NULL,
  processing_job_id text NOT NULL UNIQUE REFERENCES processing_jobs(id),
  rule_version text NOT NULL,
  imported_count integer NOT NULL DEFAULT 0 CHECK (imported_count >= 0),
  proposed_count integer NOT NULL DEFAULT 0 CHECK (proposed_count >= 0),
  exception_count integer NOT NULL DEFAULT 0 CHECK (exception_count >= 0),
  completed_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organisation_id, workspace_id)
    REFERENCES workspaces(organisation_id, id) ON DELETE RESTRICT
);

CREATE TABLE control_transactions (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  workspace_id text NOT NULL,
  source_file_id text NOT NULL,
  evidence_item_id text NOT NULL,
  source_row integer NOT NULL CHECK (source_row >= 2),
  side text NOT NULL CHECK (side IN ('bank', 'ledger')),
  transaction_date date NOT NULL,
  reference text NOT NULL CHECK (char_length(reference) BETWEEN 1 AND 160),
  counterparty text NOT NULL DEFAULT '',
  amount_minor bigint NOT NULL,
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, workspace_id, id),
  UNIQUE (organisation_id, workspace_id, source_file_id, source_row),
  FOREIGN KEY (organisation_id, workspace_id, source_file_id)
    REFERENCES source_files(organisation_id, workspace_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organisation_id, workspace_id, evidence_item_id)
    REFERENCES evidence_items(organisation_id, workspace_id, id) ON DELETE RESTRICT
);
CREATE INDEX control_transactions_lookup ON control_transactions
  (organisation_id, workspace_id, side, transaction_date, amount_minor);

CREATE TABLE supplier_snapshots (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  workspace_id text NOT NULL,
  source_file_id text NOT NULL,
  source_row integer NOT NULL CHECK (source_row >= 2),
  supplier_key text NOT NULL,
  account_fingerprint text NOT NULL CHECK (account_fingerprint ~ '^[a-f0-9]{64}$'),
  account_last_four text NOT NULL CHECK (account_last_four ~ '^[0-9]{4}$'),
  effective_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, workspace_id, source_file_id, supplier_key),
  FOREIGN KEY (organisation_id, workspace_id, source_file_id)
    REFERENCES source_files(organisation_id, workspace_id, id) ON DELETE RESTRICT
);
CREATE INDEX supplier_snapshots_history ON supplier_snapshots
  (organisation_id, workspace_id, supplier_key, effective_date DESC);

CREATE TABLE match_proposals (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  workspace_id text NOT NULL,
  bank_transaction_id text NOT NULL,
  ledger_transaction_id text NOT NULL,
  method text NOT NULL CHECK (method IN ('exact', 'tolerance')),
  score integer NOT NULL CHECK (score BETWEEN 0 AND 100),
  rule_version text NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'proposed'
    CHECK (status IN ('proposed', 'accepted', 'rejected')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  reviewed_by text REFERENCES users(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, workspace_id, id),
  UNIQUE (organisation_id, workspace_id, bank_transaction_id),
  UNIQUE (organisation_id, workspace_id, ledger_transaction_id),
  FOREIGN KEY (organisation_id, workspace_id, bank_transaction_id)
    REFERENCES control_transactions(organisation_id, workspace_id, id),
  FOREIGN KEY (organisation_id, workspace_id, ledger_transaction_id)
    REFERENCES control_transactions(organisation_id, workspace_id, id)
);

CREATE TABLE match_decisions (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  workspace_id text NOT NULL,
  proposal_id text NOT NULL,
  actor_user_id text NOT NULL REFERENCES users(id),
  decision text NOT NULL CHECK (decision IN ('accepted', 'rejected')),
  rationale text NOT NULL CHECK (char_length(rationale) BETWEEN 5 AND 1000),
  proposal_version integer NOT NULL CHECK (proposal_version > 1),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organisation_id, workspace_id, proposal_id)
    REFERENCES match_proposals(organisation_id, workspace_id, id)
);

CREATE TABLE control_exceptions (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  workspace_id text NOT NULL,
  exception_key text NOT NULL,
  exception_type text NOT NULL CHECK (exception_type IN
    ('duplicate', 'unmatched', 'supplier_change', 'rejected_match')),
  severity text NOT NULL CHECK (severity IN ('low', 'medium', 'high')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN
    ('open', 'in_review', 'resolved', 'converted')),
  reason text NOT NULL,
  source_file_id text NOT NULL,
  evidence_item_id text,
  transaction_id text,
  supplier_snapshot_id text REFERENCES supplier_snapshots(id),
  owner_user_id text REFERENCES users(id),
  due_date date,
  resolution_decision text,
  resolution_rationale text,
  resolved_by text REFERENCES users(id),
  resolved_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, workspace_id, id),
  UNIQUE (organisation_id, workspace_id, exception_key),
  FOREIGN KEY (organisation_id, workspace_id, source_file_id)
    REFERENCES source_files(organisation_id, workspace_id, id),
  FOREIGN KEY (organisation_id, workspace_id, evidence_item_id)
    REFERENCES evidence_items(organisation_id, workspace_id, id),
  FOREIGN KEY (organisation_id, workspace_id, transaction_id)
    REFERENCES control_transactions(organisation_id, workspace_id, id)
);
CREATE INDEX control_exceptions_queue ON control_exceptions
  (organisation_id, workspace_id, status, severity, created_at DESC);

CREATE TABLE exception_events (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  workspace_id text NOT NULL,
  exception_id text NOT NULL,
  actor_user_id text NOT NULL REFERENCES users(id),
  action text NOT NULL CHECK (action IN ('comment', 'assigned', 'resolved', 'reopened', 'converted')),
  comment text CHECK (comment IS NULL OR char_length(comment) BETWEEN 1 AND 1000),
  safe_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organisation_id, workspace_id, exception_id)
    REFERENCES control_exceptions(organisation_id, workspace_id, id)
);
CREATE INDEX exception_events_history ON exception_events
  (organisation_id, workspace_id, exception_id, occurred_at DESC);

CREATE TABLE control_case_handoffs (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  workspace_id text NOT NULL,
  exception_id text NOT NULL,
  evidence_item_id text,
  owner_user_id text REFERENCES users(id),
  severity text NOT NULL CHECK (severity IN ('low', 'medium', 'high')),
  due_date date,
  status text NOT NULL DEFAULT 'awaiting_investigation'
    CHECK (status IN ('awaiting_investigation')),
  created_by text NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, workspace_id, exception_id),
  FOREIGN KEY (organisation_id, workspace_id, exception_id)
    REFERENCES control_exceptions(organisation_id, workspace_id, id),
  FOREIGN KEY (organisation_id, workspace_id, evidence_item_id)
    REFERENCES evidence_items(organisation_id, workspace_id, id)
);

CREATE TABLE control_exports (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  workspace_id text NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  checksum_sha256 text NOT NULL CHECK (checksum_sha256 ~ '^[a-f0-9]{64}$'),
  csv_body text NOT NULL,
  created_by text NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, workspace_id, version),
  FOREIGN KEY (organisation_id, workspace_id)
    REFERENCES workspaces(organisation_id, id)
);

CREATE FUNCTION reject_control_history_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'control history is append-only';
END;
$$;
CREATE TRIGGER match_decisions_no_update BEFORE UPDATE OR DELETE ON match_decisions
  FOR EACH ROW EXECUTE FUNCTION reject_control_history_mutation();
CREATE TRIGGER exception_events_no_update BEFORE UPDATE OR DELETE ON exception_events
  FOR EACH ROW EXECUTE FUNCTION reject_control_history_mutation();
CREATE TRIGGER control_exports_no_update BEFORE UPDATE OR DELETE ON control_exports
  FOR EACH ROW EXECUTE FUNCTION reject_control_history_mutation();

ALTER TABLE control_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE control_runs FORCE ROW LEVEL SECURITY;
ALTER TABLE control_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE control_transactions FORCE ROW LEVEL SECURITY;
ALTER TABLE supplier_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_snapshots FORCE ROW LEVEL SECURITY;
ALTER TABLE match_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_proposals FORCE ROW LEVEL SECURITY;
ALTER TABLE match_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_decisions FORCE ROW LEVEL SECURITY;
ALTER TABLE control_exceptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE control_exceptions FORCE ROW LEVEL SECURITY;
ALTER TABLE exception_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE exception_events FORCE ROW LEVEL SECURITY;
ALTER TABLE control_case_handoffs ENABLE ROW LEVEL SECURITY;
ALTER TABLE control_case_handoffs FORCE ROW LEVEL SECURITY;
ALTER TABLE control_exports ENABLE ROW LEVEL SECURITY;
ALTER TABLE control_exports FORCE ROW LEVEL SECURITY;

CREATE POLICY control_runs_tenant ON control_runs USING
  (organisation_id = nullif(current_setting('app.organisation_id', true), ''))
  WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), ''));
CREATE POLICY control_transactions_tenant ON control_transactions USING
  (organisation_id = nullif(current_setting('app.organisation_id', true), ''))
  WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), ''));
CREATE POLICY supplier_snapshots_tenant ON supplier_snapshots USING
  (organisation_id = nullif(current_setting('app.organisation_id', true), ''))
  WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), ''));
CREATE POLICY match_proposals_tenant ON match_proposals USING
  (organisation_id = nullif(current_setting('app.organisation_id', true), ''))
  WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), ''));
CREATE POLICY match_decisions_tenant ON match_decisions USING
  (organisation_id = nullif(current_setting('app.organisation_id', true), ''))
  WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), ''));
CREATE POLICY control_exceptions_tenant ON control_exceptions USING
  (organisation_id = nullif(current_setting('app.organisation_id', true), ''))
  WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), ''));
CREATE POLICY exception_events_tenant ON exception_events USING
  (organisation_id = nullif(current_setting('app.organisation_id', true), ''))
  WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), ''));
CREATE POLICY control_case_handoffs_tenant ON control_case_handoffs USING
  (organisation_id = nullif(current_setting('app.organisation_id', true), ''))
  WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), ''));
CREATE POLICY control_exports_tenant ON control_exports USING
  (organisation_id = nullif(current_setting('app.organisation_id', true), ''))
  WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), ''));

INSERT INTO schema_migrations(version) VALUES ('0004_phase_4_control');
COMMIT;
