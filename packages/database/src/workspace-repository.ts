import type { PoolClient } from "pg";

export type WorkspaceDetailRow = {
  id: string;
  organisation_id: string;
  client_name: string;
  client_reference: string;
  reporting_period_end: string;
  retention_policy_code: string;
  status: "draft" | "active" | "archived";
  owner_user_id: string;
  owner_display_name: string;
  workspace_role: "lead" | "reviewer" | "auditor";
  version: number;
  source_file_count: number;
  open_processing_job_count: number;
  evidence_item_count: number;
  unreviewed_evidence_count: number;
};

export async function listAccessibleWorkspaces(
  client: PoolClient,
  organisationId: string,
  userId: string,
) {
  const result = await client.query<{
    id: string;
    client_name: string;
    client_reference: string;
    reporting_period_end: string;
    status: "draft" | "active" | "archived";
    workspace_role: "lead" | "reviewer" | "auditor";
    source_file_count: number;
    latest_processing_status: string | null;
  }>(
    `SELECT w.id, w.client_name, w.client_reference,
            w.reporting_period_end::text, w.status,
            wm.role AS workspace_role,
            count(DISTINCT sf.id)::int AS source_file_count,
            (array_agg(pj.status ORDER BY pj.created_at DESC)
              FILTER (WHERE pj.id IS NOT NULL))[1] AS latest_processing_status
       FROM workspaces w
       JOIN workspace_memberships wm
         ON wm.organisation_id = w.organisation_id
        AND wm.workspace_id = w.id
      WHERE w.organisation_id = $1
        AND wm.user_id = $2
        AND wm.status = 'active'
      LEFT JOIN source_files sf
        ON sf.organisation_id = w.organisation_id
       AND sf.workspace_id = w.id
       AND sf.status <> 'deleted'
      LEFT JOIN processing_jobs pj
        ON pj.organisation_id = sf.organisation_id
       AND pj.source_file_id = sf.id
      GROUP BY w.id, wm.role
      ORDER BY w.client_name, w.id`,
    [organisationId, userId],
  );
  return result.rows;
}

export async function findAccessibleWorkspace(
  client: PoolClient,
  organisationId: string,
  workspaceId: string,
  userId: string,
) {
  const result = await client.query<WorkspaceDetailRow>(
    `SELECT w.id, w.organisation_id, w.client_name, w.client_reference,
            w.reporting_period_end::text, w.retention_policy_code, w.status,
            w.owner_user_id, owner.display_name AS owner_display_name,
            wm.role AS workspace_role, w.version,
            (SELECT count(*)::int FROM source_files sf
              WHERE sf.organisation_id = w.organisation_id
                AND sf.workspace_id = w.id AND sf.status <> 'deleted')
              AS source_file_count,
            (SELECT count(*)::int FROM processing_jobs pj
              WHERE pj.organisation_id = w.organisation_id
                AND pj.workspace_id = w.id
                AND pj.status IN ('waiting', 'validating', 'processing', 'needs_input'))
              AS open_processing_job_count,
            (SELECT count(*)::int FROM evidence_items ei
              WHERE ei.organisation_id = w.organisation_id
                AND ei.workspace_id = w.id) AS evidence_item_count,
            (SELECT count(*)::int FROM evidence_items ei
              WHERE ei.organisation_id = w.organisation_id
                AND ei.workspace_id = w.id AND ei.review_status = 'unreviewed')
              AS unreviewed_evidence_count
       FROM workspaces w
       JOIN workspace_memberships wm
         ON wm.organisation_id = w.organisation_id
        AND wm.workspace_id = w.id
        AND wm.user_id = $3
        AND wm.status = 'active'
       JOIN users owner ON owner.id = w.owner_user_id
      WHERE w.organisation_id = $1 AND w.id = $2`,
    [organisationId, workspaceId, userId],
  );
  return result.rows[0] ?? null;
}
