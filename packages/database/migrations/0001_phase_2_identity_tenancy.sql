BEGIN;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE organisations (
  id text PRIMARY KEY,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 160),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'archived')),
  timezone text NOT NULL DEFAULT 'Europe/London',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id text PRIMARY KEY,
  identity_provider text NOT NULL,
  identity_provider_subject text NOT NULL,
  email text NOT NULL CHECK (email = lower(email)),
  display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 160),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (identity_provider, identity_provider_subject),
  UNIQUE (email)
);

CREATE TABLE memberships (
  id text PRIMARY KEY,
  organisation_id text NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  role text NOT NULL CHECK (role IN ('admin', 'lead', 'reviewer', 'auditor')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, user_id)
);

CREATE TABLE workspaces (
  id text PRIMARY KEY,
  organisation_id text NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  client_name text NOT NULL CHECK (char_length(client_name) BETWEEN 2 AND 200),
  client_reference text NOT NULL CHECK (client_reference ~ '^[A-Za-z0-9_-]+$'),
  reporting_period_end date NOT NULL,
  retention_policy_code text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'archived')),
  created_by text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, id),
  UNIQUE (organisation_id, client_reference)
);

CREATE TABLE workspace_memberships (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  workspace_id text NOT NULL,
  user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  role text NOT NULL CHECK (role IN ('lead', 'reviewer', 'auditor')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organisation_id, workspace_id)
    REFERENCES workspaces(organisation_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organisation_id, user_id)
    REFERENCES memberships(organisation_id, user_id) ON DELETE RESTRICT,
  UNIQUE (organisation_id, workspace_id, user_id)
);

CREATE TABLE idempotency_keys (
  organisation_id text NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  idempotency_key text NOT NULL,
  operation text NOT NULL,
  request_hash text NOT NULL,
  response_status integer,
  response_body jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (organisation_id, idempotency_key)
);

CREATE TABLE audit_events (
  id text PRIMARY KEY,
  organisation_id text NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  workspace_id text,
  actor_user_id text REFERENCES users(id) ON DELETE RESTRICT,
  action text NOT NULL,
  subject_type text NOT NULL,
  subject_id text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  correlation_id text NOT NULL,
  safe_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  FOREIGN KEY (organisation_id, workspace_id)
    REFERENCES workspaces(organisation_id, id) ON DELETE RESTRICT
);

CREATE INDEX memberships_user_lookup
  ON memberships(user_id, status, organisation_id);
CREATE INDEX workspace_memberships_user_lookup
  ON workspace_memberships(user_id, status, workspace_id);
CREATE INDEX workspaces_organisation_status
  ON workspaces(organisation_id, status, id);
CREATE INDEX audit_events_workspace_time
  ON audit_events(organisation_id, workspace_id, occurred_at DESC);

CREATE FUNCTION reject_audit_event_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit events are append-only';
END;
$$;

CREATE TRIGGER audit_events_no_update
  BEFORE UPDATE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION reject_audit_event_mutation();
CREATE TRIGGER audit_events_no_delete
  BEFORE DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION reject_audit_event_mutation();

ALTER TABLE organisations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organisations FORCE ROW LEVEL SECURITY;
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspaces FORCE ROW LEVEL SECURITY;
ALTER TABLE workspace_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_memberships FORCE ROW LEVEL SECURITY;
ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE idempotency_keys FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events FORCE ROW LEVEL SECURITY;

CREATE POLICY organisations_tenant_isolation ON organisations
  USING (id = nullif(current_setting('app.organisation_id', true), ''))
  WITH CHECK (id = nullif(current_setting('app.organisation_id', true), ''));

CREATE POLICY memberships_tenant_isolation ON memberships
  USING (
    organisation_id = nullif(current_setting('app.organisation_id', true), '')
    OR user_id = nullif(current_setting('app.user_id', true), '')
  )
  WITH CHECK (
    organisation_id = nullif(current_setting('app.organisation_id', true), '')
  );

CREATE POLICY workspaces_tenant_isolation ON workspaces
  USING (organisation_id = nullif(current_setting('app.organisation_id', true), ''))
  WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), ''));

CREATE POLICY workspace_memberships_tenant_isolation ON workspace_memberships
  USING (
    organisation_id = nullif(current_setting('app.organisation_id', true), '')
    OR user_id = nullif(current_setting('app.user_id', true), '')
  )
  WITH CHECK (
    organisation_id = nullif(current_setting('app.organisation_id', true), '')
  );

CREATE POLICY idempotency_keys_tenant_isolation ON idempotency_keys
  USING (organisation_id = nullif(current_setting('app.organisation_id', true), ''))
  WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), ''));

CREATE POLICY audit_events_tenant_isolation ON audit_events
  USING (organisation_id = nullif(current_setting('app.organisation_id', true), ''))
  WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), ''));

INSERT INTO schema_migrations(version) VALUES ('0001_phase_2_identity_tenancy');

COMMIT;

