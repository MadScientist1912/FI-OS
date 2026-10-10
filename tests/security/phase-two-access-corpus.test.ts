import assert from "node:assert/strict";
import test from "node:test";
import {
  AccessDeniedError,
  canPerformOrganisationAction,
  requireWorkspaceAction,
  ResourceUnavailableError,
  type OrganisationAction,
} from "../../packages/permissions/src";
import type { OrganisationRole } from "../../packages/contracts/src/identity";
import {
  AMAZON_ACCESS_CHALLENGE_ROW_COUNT,
  generateWorkspaceAccessCorpus,
  type ExpectedAccessResult,
} from "../datasets/phase-two-access-corpus";

const organisationActions: readonly OrganisationAction[] = [
  "organisation.read",
  "organisation.manage",
  "members.read",
  "members.manage",
  "workspace.create",
  "workspace.list",
];

const expectedOrganisationActions: Readonly<
  Record<OrganisationRole, ReadonlySet<OrganisationAction>>
> = {
  admin: new Set(organisationActions),
  lead: new Set([
    "organisation.read",
    "members.read",
    "workspace.create",
    "workspace.list",
  ]),
  reviewer: new Set(["organisation.read", "workspace.list"]),
  auditor: new Set(["organisation.read", "workspace.list"]),
};

function evaluateProbe(
  probe: ReturnType<typeof generateWorkspaceAccessCorpus>[number],
): ExpectedAccessResult {
  try {
    requireWorkspaceAction(
      probe.principal,
      probe.membership,
      probe.recordOrganisationId,
      probe.action,
    );
    return "allow";
  } catch (error) {
    if (error instanceof ResourceUnavailableError) return "hide";
    if (error instanceof AccessDeniedError) return "deny";
    throw error;
  }
}

test("internet-informed access corpus preserves 32,769 expected decisions", (context) => {
  const corpus = generateWorkspaceAccessCorpus();
  const resultCounts: Record<ExpectedAccessResult, number> = {
    allow: 0,
    deny: 0,
    hide: 0,
  };
  const scenarios = new Set<string>();
  const scenarioCounts = new Map<string, number>();

  assert.equal(corpus.length, AMAZON_ACCESS_CHALLENGE_ROW_COUNT);
  for (const probe of corpus) {
    scenarios.add(probe.scenario);
    scenarioCounts.set(
      probe.scenario,
      (scenarioCounts.get(probe.scenario) ?? 0) + 1,
    );
    const actual = evaluateProbe(probe);
    resultCounts[actual] += 1;
    assert.equal(actual, probe.expected, `${probe.id}: ${probe.scenario}`);
  }

  assert.deepEqual(
    [...scenarios].sort(),
    [
      "authorised",
      "cross-tenant-reference",
      "different-user-membership",
      "disabled-membership",
      "missing-membership",
      "vertical-privilege-escalation",
    ],
  );
  assert.ok(resultCounts.allow > 0);
  assert.ok(resultCounts.deny > 0);
  assert.ok(resultCounts.hide > 0);
  context.diagnostic(`decision counts: ${JSON.stringify(resultCounts)}`);
  context.diagnostic(
    `scenario counts: ${JSON.stringify(Object.fromEntries(scenarioCounts))}`,
  );
});

test("the access corpus is deterministic and safe to reproduce", () => {
  const first = generateWorkspaceAccessCorpus(250);
  const second = generateWorkspaceAccessCorpus(250);
  assert.deepEqual(first, second);
  assert.equal(
    first.some((probe) => probe.principal.email.endsWith("@example.invalid")),
    true,
  );
});

test("all 24 organisation role and action combinations match policy", () => {
  const roles = Object.keys(
    expectedOrganisationActions,
  ) as OrganisationRole[];
  let checked = 0;
  for (const role of roles) {
    for (const action of organisationActions) {
      assert.equal(
        canPerformOrganisationAction(role, action),
        expectedOrganisationActions[role].has(action),
        `${role}: ${action}`,
      );
      checked += 1;
    }
  }
  assert.equal(checked, 24);
});
