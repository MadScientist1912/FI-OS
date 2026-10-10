import assert from "node:assert/strict";
import test from "node:test";
import {
  permissionFor,
  roles,
  workspace,
  workspaces,
} from "../../apps/web/modules/demo-data";

test("the Phase 1 preview exposes the four planned roles", () => {
  assert.deepEqual(
    roles.map((role) => role.value),
    ["admin", "lead", "reviewer", "auditor"],
  );
});

test("role-aware presentation follows the planned authority boundary", () => {
  assert.equal(permissionFor("admin", "manage"), true);
  assert.equal(permissionFor("admin", "approve"), false);
  assert.equal(permissionFor("lead", "approve"), true);
  assert.equal(permissionFor("reviewer", "review"), true);
  assert.equal(permissionFor("reviewer", "create"), false);
  assert.equal(permissionFor("auditor", "review"), false);
});

test("synthetic workspace links conclusions back to registered evidence", () => {
  const evidenceIds = new Set(workspace.evidence.map((item) => item.id));
  assert.ok(
    workspace.transactions.every((item) => evidenceIds.has(item.source)),
  );
  assert.ok(workspace.exception.evidence.every((id) => evidenceIds.has(id)));
  assert.ok(
    workspace.assessment.fields.every((field) => evidenceIds.has(field.source)),
  );
  assert.ok(
    workspace.assessment.ratio.inputs.every((id) => evidenceIds.has(id)),
  );
  assert.equal(
    workspaces.every((item) => item.clientName.length > 0),
    true,
  );
});
