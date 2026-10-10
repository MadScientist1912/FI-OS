import type { PoolClient } from "pg";
import type {
  AuthenticatedPrincipal,
  OrganisationRole,
  WorkspaceAccess,
  WorkspaceRole,
} from "../../contracts/src/identity";

type UserRow = {
  id: string;
  email: string;
  display_name: string;
  status: "active" | "disabled";
};

type MembershipRow = {
  organisation_id: string;
  role: OrganisationRole;
};

export async function findUserByProviderSubject(
  client: PoolClient,
  provider: string,
  subject: string,
) {
  const result = await client.query<UserRow>(
    `SELECT id, email, display_name, status
       FROM users
      WHERE identity_provider = $1 AND identity_provider_subject = $2`,
    [provider, subject],
  );
  return result.rows[0] ?? null;
}

export async function findActivePrincipalMembership(
  client: PoolClient,
  user: UserRow,
  preferredOrganisationId?: string,
): Promise<AuthenticatedPrincipal | null> {
  if (user.status !== "active") return null;

  const result = await client.query<MembershipRow>(
    `SELECT m.organisation_id, m.role
       FROM memberships m
      WHERE m.user_id = $1
        AND m.status = 'active'
        AND ($2::text IS NULL OR m.organisation_id = $2)
      ORDER BY m.organisation_id
      LIMIT 2`,
    [user.id, preferredOrganisationId ?? null],
  );

  if (result.rows.length !== 1) return null;
  const membership = result.rows[0]!;
  await client.query("SELECT set_config('app.organisation_id', $1, true)", [
    membership.organisation_id,
  ]);
  const organisation = await client.query<{ name: string }>(
    "SELECT name FROM organisations WHERE id = $1 AND status = 'active'",
    [membership.organisation_id],
  );
  if (!organisation.rows[0]) return null;
  return {
    userId: user.id,
    providerSubject: "",
    email: user.email,
    displayName: user.display_name,
    organisationId: membership.organisation_id,
    organisationName: organisation.rows[0].name,
    organisationRole: membership.role,
  };
}

export async function findWorkspaceAccess(
  client: PoolClient,
  workspaceId: string,
  userId: string,
): Promise<WorkspaceAccess | null> {
  const result = await client.query<{
    organisation_id: string;
    workspace_id: string;
    user_id: string;
    role: WorkspaceRole;
    status: "active" | "disabled";
  }>(
    `SELECT organisation_id, workspace_id, user_id, role, status
       FROM workspace_memberships
      WHERE workspace_id = $1 AND user_id = $2`,
    [workspaceId, userId],
  );
  const row = result.rows[0];
  return row
    ? {
        organisationId: row.organisation_id,
        workspaceId: row.workspace_id,
        userId: row.user_id,
        role: row.role,
        status: row.status,
      }
    : null;
}

export async function listOrganisationMembers(
  client: PoolClient,
  organisationId: string,
) {
  const result = await client.query<{
    user_id: string;
    email: string;
    display_name: string;
    role: OrganisationRole;
    status: "active" | "disabled";
  }>(
    `SELECT m.user_id, u.email, u.display_name, m.role, m.status
       FROM memberships m
       JOIN users u ON u.id = m.user_id
      WHERE m.organisation_id = $1
      ORDER BY u.display_name, m.user_id`,
    [organisationId],
  );
  return result.rows;
}
