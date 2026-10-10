BEGIN;

ALTER TABLE source_files
  ADD CONSTRAINT source_files_tenant_identity
  UNIQUE (organisation_id, workspace_id, id);

CREATE TABLE evidence_items (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  workspace_id text NOT NULL,
  source_file_id text NOT NULL,
  evidence_type text NOT NULL CHECK (char_length(evidence_type) BETWEEN 2 AND 80),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 160),
  original_value text NOT NULL,
  normalised_value text,
  currency text CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
  source_location jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(source_location) = 'object'),
  extraction_method text NOT NULL CHECK (extraction_method IN (
    'manual', 'deterministic', 'ocr', 'ai_assisted'
  )),
  method_version text NOT NULL CHECK (char_length(method_version) BETWEEN 1 AND 80),
  confidence numeric(5,4) CHECK (
    confidence IS NULL OR (confidence >= 0 AND confidence <= 1)
  ),
  review_status text NOT NULL DEFAULT 'unreviewed' CHECK (review_status IN (
    'unreviewed', 'accepted', 'corrected', 'unsupported', 'rejected'
  )),
  reviewer_correction text,
  reviewer_rationale text,
  reviewed_by text REFERENCES users(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, workspace_id, id),
  FOREIGN KEY (organisation_id, workspace_id)
    REFERENCES workspaces(organisation_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organisation_id, workspace_id, source_file_id)
    REFERENCES source_files(organisation_id, workspace_id, id) ON DELETE RESTRICT,
  CHECK (
    (review_status = 'unreviewed' AND reviewed_by IS NULL AND reviewed_at IS NULL)
    OR
    (review_status <> 'unreviewed' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
  ),
  CHECK (review_status <> 'corrected' OR reviewer_correction IS NOT NULL)
);

CREATE INDEX evidence_items_workspace_status
  ON evidence_items(organisation_id, workspace_id, review_status, created_at DESC);
CREATE INDEX evidence_items_source_file
  ON evidence_items(organisation_id, workspace_id, source_file_id);

CREATE TABLE evidence_reviews (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  workspace_id text NOT NULL,
  evidence_item_id text NOT NULL,
  actor_user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  previous_status text NOT NULL CHECK (previous_status IN (
    'unreviewed', 'accepted', 'corrected', 'unsupported', 'rejected'
  )),
  decision text NOT NULL CHECK (decision IN (
    'accepted', 'corrected', 'unsupported', 'rejected'
  )),
  previous_normalised_value text,
  resulting_normalised_value text,
  correction text,
  rationale text NOT NULL CHECK (char_length(rationale) BETWEEN 5 AND 1000),
  evidence_version integer NOT NULL CHECK (evidence_version > 1),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organisation_id, workspace_id)
    REFERENCES workspaces(organisation_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organisation_id, workspace_id, evidence_item_id)
    REFERENCES evidence_items(organisation_id, workspace_id, id) ON DELETE RESTRICT
);

CREATE INDEX evidence_reviews_item_time
  ON evidence_reviews(organisation_id, workspace_id, evidence_item_id, occurred_at DESC);

CREATE FUNCTION reject_evidence_review_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'evidence reviews are append-only';
END;
$$;

CREATE TRIGGER evidence_reviews_no_update
  BEFORE UPDATE ON evidence_reviews
  FOR EACH ROW EXECUTE FUNCTION reject_evidence_review_mutation();
CREATE TRIGGER evidence_reviews_no_delete
  BEFORE DELETE ON evidence_reviews
  FOR EACH ROW EXECUTE FUNCTION reject_evidence_review_mutation();

ALTER TABLE evidence_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence_items FORCE ROW LEVEL SECURITY;
ALTER TABLE evidence_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence_reviews FORCE ROW LEVEL SECURITY;

CREATE POLICY evidence_items_tenant_isolation ON evidence_items
  USING (organisation_id = nullif(current_setting('app.organisation_id', true), ''))
  WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), ''));

CREATE POLICY evidence_reviews_tenant_isolation ON evidence_reviews
  USING (organisation_id = nullif(current_setting('app.organisation_id', true), ''))
  WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), ''));

INSERT INTO schema_migrations(version) VALUES ('0003_phase_3_evidence_foundation');

COMMIT;
