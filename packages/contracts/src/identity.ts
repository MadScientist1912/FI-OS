export const organisationRoles = [
  "admin",
  "lead",
  "reviewer",
  "auditor",
] as const;

export const workspaceRoles = ["lead", "reviewer", "auditor"] as const;

export const membershipStatuses = ["active", "disabled"] as const;
export const workspaceStatuses = ["draft", "active", "archived"] as const;

export type OrganisationRole = (typeof organisationRoles)[number];
export type WorkspaceRole = (typeof workspaceRoles)[number];
export type MembershipStatus = (typeof membershipStatuses)[number];
export type WorkspaceStatus = (typeof workspaceStatuses)[number];

export type AuthenticatedPrincipal = {
  userId: string;
  providerSubject: string;
  email: string;
  displayName: string;
  organisationId: string;
  organisationName: string;
  organisationRole: OrganisationRole;
};

export type WorkspaceAccess = {
  organisationId: string;
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
  status: MembershipStatus;
};
