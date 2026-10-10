import type {
  AuthenticatedPrincipal,
  OrganisationRole,
  WorkspaceAccess,
  WorkspaceRole,
} from "../../contracts/src/identity";

export const organisationActions = [
  "organisation.read",
  "organisation.manage",
  "members.read",
  "members.manage",
  "workspace.create",
  "workspace.list",
] as const;

export const workspaceActions = [
  "workspace.read",
  "workspace.update",
  "workspace.archive",
  "evidence.read",
  "evidence.review",
  "control.review",
  "assessment.approve",
  "investigation.approve",
  "export.read",
  "export.create",
  "audit.read",
] as const;

export type OrganisationAction = (typeof organisationActions)[number];
export type WorkspaceAction = (typeof workspaceActions)[number];

const organisationPermissions = {
  admin: new Set<OrganisationAction>([
    "organisation.read",
    "organisation.manage",
    "members.read",
    "members.manage",
    "workspace.create",
    "workspace.list",
  ]),
  lead: new Set<OrganisationAction>([
    "organisation.read",
    "members.read",
    "workspace.create",
    "workspace.list",
  ]),
  reviewer: new Set<OrganisationAction>([
    "organisation.read",
    "workspace.list",
  ]),
  auditor: new Set<OrganisationAction>(["organisation.read", "workspace.list"]),
} satisfies Record<OrganisationRole, ReadonlySet<OrganisationAction>>;

const workspacePermissions = {
  lead: new Set<WorkspaceAction>([
    "workspace.read",
    "workspace.update",
    "workspace.archive",
    "evidence.read",
    "evidence.review",
    "control.review",
    "assessment.approve",
    "investigation.approve",
    "export.read",
    "export.create",
    "audit.read",
  ]),
  reviewer: new Set<WorkspaceAction>([
    "workspace.read",
    "evidence.read",
    "evidence.review",
    "control.review",
    "export.read",
  ]),
  auditor: new Set<WorkspaceAction>([
    "workspace.read",
    "evidence.read",
    "export.read",
    "audit.read",
  ]),
} satisfies Record<WorkspaceRole, ReadonlySet<WorkspaceAction>>;

export class AccessDeniedError extends Error {
  readonly code = "ACCESS_DENIED";

  constructor() {
    super("This action is not available for the current user");
    this.name = "AccessDeniedError";
  }
}

export class ResourceUnavailableError extends Error {
  readonly code = "RESOURCE_NOT_FOUND";

  constructor() {
    super("The requested resource is unavailable");
    this.name = "ResourceUnavailableError";
  }
}

export function canPerformOrganisationAction(
  role: OrganisationRole,
  action: OrganisationAction,
) {
  return organisationPermissions[role].has(action);
}

export function canPerformWorkspaceAction(
  role: WorkspaceRole,
  action: WorkspaceAction,
) {
  return workspacePermissions[role].has(action);
}

export function requireOrganisationAction(
  principal: AuthenticatedPrincipal,
  action: OrganisationAction,
) {
  if (!canPerformOrganisationAction(principal.organisationRole, action)) {
    throw new AccessDeniedError();
  }
}

export function requireWorkspaceAction(
  principal: AuthenticatedPrincipal,
  membership: WorkspaceAccess | null,
  recordOrganisationId: string,
  action: WorkspaceAction,
) {
  if (
    recordOrganisationId !== principal.organisationId ||
    membership?.organisationId !== principal.organisationId ||
    membership.userId !== principal.userId ||
    membership.status !== "active"
  ) {
    throw new ResourceUnavailableError();
  }

  if (!canPerformWorkspaceAction(membership.role, action)) {
    throw new AccessDeniedError();
  }
}

export function permissionsFor(
  organisationRole: OrganisationRole,
  workspaceRole?: WorkspaceRole,
) {
  return {
    organisation: organisationActions.filter((action) =>
      organisationPermissions[organisationRole].has(action),
    ),
    workspace: workspaceRole
      ? workspaceActions.filter((action) =>
          workspacePermissions[workspaceRole].has(action),
        )
      : [],
  };
}
