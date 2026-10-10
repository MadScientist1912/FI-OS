import type {
  AuthenticatedPrincipal,
  MembershipStatus,
  WorkspaceAccess,
  WorkspaceRole,
} from "../../packages/contracts/src/identity";
import type { WorkspaceAction } from "../../packages/permissions/src";

export const AMAZON_ACCESS_CHALLENGE_ROW_COUNT = 32_769;

export type ExpectedAccessResult = "allow" | "deny" | "hide";

export type WorkspaceAccessProbe = {
  id: string;
  principal: AuthenticatedPrincipal;
  membership: WorkspaceAccess | null;
  recordOrganisationId: string;
  action: WorkspaceAction;
  expected: ExpectedAccessResult;
  scenario:
    | "authorised"
    | "vertical-privilege-escalation"
    | "cross-tenant-reference"
    | "missing-membership"
    | "disabled-membership"
    | "different-user-membership";
};

const workspaceRoles: readonly WorkspaceRole[] = [
  "lead",
  "reviewer",
  "auditor",
];

const workspaceActions: readonly WorkspaceAction[] = [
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
];

// This is the policy oracle for the generated corpus. Keep it independent of
// the production permission maps so an accidental product change fails tests.
const expectedActionsByRole: Readonly<
  Record<WorkspaceRole, ReadonlySet<WorkspaceAction>>
> = {
  lead: new Set(workspaceActions),
  reviewer: new Set([
    "workspace.read",
    "evidence.read",
    "evidence.review",
    "control.review",
    "export.read",
  ]),
  auditor: new Set([
    "workspace.read",
    "evidence.read",
    "export.read",
    "audit.read",
  ]),
};

function pick<T>(items: readonly T[], index: number): T {
  const item = items[index % items.length];
  if (item === undefined) {
    throw new Error("Access corpus source list cannot be empty");
  }
  return item;
}

function classifyScenario(index: number): WorkspaceAccessProbe["scenario"] {
  if (index % 17 === 0) return "cross-tenant-reference";
  if (index % 13 === 0) return "missing-membership";
  if (index % 11 === 0) return "disabled-membership";
  if (index % 7 === 0) return "different-user-membership";
  return "authorised";
}

export function generateWorkspaceAccessCorpus(
  size = AMAZON_ACCESS_CHALLENGE_ROW_COUNT,
): WorkspaceAccessProbe[] {
  return Array.from({ length: size }, (_, index) => {
    const organisationIndex = index % 23;
    const organisationId = `org_corpus_${organisationIndex.toString().padStart(2, "0")}`;
    const userId = `usr_corpus_${(index % 97).toString().padStart(2, "0")}`;
    const role = pick(workspaceRoles, index * 7 + Math.floor(index / 11));
    const action = pick(workspaceActions, index * 13 + Math.floor(index / 5));
    const scenario = classifyScenario(index);
    const membershipStatus: MembershipStatus =
      scenario === "disabled-membership" ? "disabled" : "active";
    const membershipOrganisationId =
      scenario === "cross-tenant-reference"
        ? `org_corpus_${((organisationIndex + 1) % 23).toString().padStart(2, "0")}`
        : organisationId;
    const recordOrganisationId = membershipOrganisationId;
    const membership =
      scenario === "missing-membership"
        ? null
        : {
            organisationId: membershipOrganisationId,
            workspaceId: `wsp_corpus_${index.toString().padStart(5, "0")}`,
            userId:
              scenario === "different-user-membership"
                ? `usr_foreign_${index}`
                : userId,
            role,
            status: membershipStatus,
          } satisfies WorkspaceAccess;

    const isHidden = scenario !== "authorised";
    const isAllowed = expectedActionsByRole[role].has(action);
    const expected: ExpectedAccessResult = isHidden
      ? "hide"
      : isAllowed
        ? "allow"
        : "deny";

    return {
      id: `probe_${index.toString().padStart(5, "0")}`,
      principal: {
        userId,
        providerSubject: `auth0|corpus-${index}`,
        email: `corpus-${index}@example.invalid`,
        displayName: `Corpus user ${index}`,
        organisationId,
        organisationName: `Corpus organisation ${organisationIndex}`,
        organisationRole: "reviewer",
      },
      membership,
      recordOrganisationId,
      action,
      expected,
      scenario:
        scenario === "authorised" && !isAllowed
          ? "vertical-privilege-escalation"
          : scenario,
    };
  });
}

