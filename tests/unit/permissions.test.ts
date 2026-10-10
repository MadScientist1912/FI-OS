import assert from "node:assert/strict";
import test from "node:test";
import type { AuthenticatedPrincipal } from "../../packages/contracts/src/identity";
import {
  AccessDeniedError,
  canPerformOrganisationAction,
  canPerformWorkspaceAction,
  requireWorkspaceAction,
  ResourceUnavailableError,
} from "../../packages/permissions/src";

const principal: AuthenticatedPrincipal = {
  userId: "usr_a",
  providerSubject: "auth0|a",
  email: "lead@example.invalid",
  displayName: "Lead reviewer",
  organisationId: "org_a",
  organisationName: "Organisation A",
  organisationRole: "lead",
};

test("organisation roles expose only their approved capabilities", () => {
  assert.equal(canPerformOrganisationAction("admin", "members.manage"), true);
  assert.equal(canPerformOrganisationAction("lead", "workspace.create"), true);
  assert.equal(canPerformOrganisationAction("reviewer", "members.read"), false);
  assert.equal(
    canPerformOrganisationAction("auditor", "members.manage"),
    false,
  );
});

test("workspace roles keep approval and review authority separate", () => {
  assert.equal(canPerformWorkspaceAction("lead", "assessment.approve"), true);
  assert.equal(canPerformWorkspaceAction("reviewer", "control.review"), true);
  assert.equal(
    canPerformWorkspaceAction("reviewer", "workspace.archive"),
    false,
  );
  assert.equal(canPerformWorkspaceAction("auditor", "evidence.review"), false);
  assert.equal(canPerformWorkspaceAction("auditor", "audit.read"), true);
});

test("cross-tenant and missing workspace memberships use the same hidden response", () => {
  assert.throws(
    () =>
      requireWorkspaceAction(
        principal,
        {
          organisationId: "org_b",
          workspaceId: "wsp_b",
          userId: "usr_a",
          role: "lead",
          status: "active",
        },
        "org_b",
        "workspace.read",
      ),
    ResourceUnavailableError,
  );
  assert.throws(
    () => requireWorkspaceAction(principal, null, "org_a", "workspace.read"),
    ResourceUnavailableError,
  );
});

test("an active membership still denies actions outside its role", () => {
  assert.throws(
    () =>
      requireWorkspaceAction(
        principal,
        {
          organisationId: "org_a",
          workspaceId: "wsp_a",
          userId: "usr_a",
          role: "reviewer",
          status: "active",
        },
        "org_a",
        "assessment.approve",
      ),
    AccessDeniedError,
  );
});
