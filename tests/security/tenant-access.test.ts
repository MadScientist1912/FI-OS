import assert from "node:assert/strict";
import test from "node:test";
import type { AuthenticatedPrincipal } from "../../packages/contracts/src/identity";
import {
  requireWorkspaceAction,
  ResourceUnavailableError,
} from "../../packages/permissions/src";

const disabledUser: AuthenticatedPrincipal = {
  userId: "usr_disabled",
  providerSubject: "auth0|disabled",
  email: "disabled@example.invalid",
  displayName: "Disabled reviewer",
  organisationId: "org_a",
  organisationName: "Organisation A",
  organisationRole: "reviewer",
};

test("a disabled workspace membership cannot reuse an existing identity session", () => {
  assert.throws(
    () =>
      requireWorkspaceAction(
        disabledUser,
        {
          organisationId: "org_a",
          workspaceId: "wsp_a",
          userId: "usr_disabled",
          role: "reviewer",
          status: "disabled",
        },
        "org_a",
        "workspace.read",
      ),
    ResourceUnavailableError,
  );
});

test("a guessed workspace identifier and a foreign workspace are indistinguishable", () => {
  const capture = (organisationId: string, hasMembership: boolean) => {
    try {
      requireWorkspaceAction(
        disabledUser,
        hasMembership
          ? {
              organisationId,
              workspaceId: "wsp_guess",
              userId: disabledUser.userId,
              role: "reviewer",
              status: "active",
            }
          : null,
        organisationId,
        "workspace.read",
      );
      return null;
    } catch (error) {
      return error;
    }
  };

  const absent = capture("org_a", false);
  const foreign = capture("org_b", true);
  assert.ok(absent instanceof ResourceUnavailableError);
  assert.ok(foreign instanceof ResourceUnavailableError);
  assert.equal(absent.code, foreign.code);
  assert.equal(absent.message, foreign.message);
});
