import assert from "node:assert/strict";
import test from "node:test";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

test("Firebase data services deny direct browser access", async () => {
  const [firestoreRules, storageRules] = await Promise.all([
    readFile("firestore.rules", "utf8"),
    readFile("storage.rules", "utf8"),
  ]);
  for (const rules of [firestoreRules, storageRules]) {
    assert.match(rules, /allow read, write: if false;/);
    assert.doesNotMatch(rules, /allow read, write: if true;/);
  }
});

test("the web runtime uses Firestore rather than the archived SQL adapter", async () => {
  const entries = await readdir("apps/web", { recursive: true });
  const sources = await Promise.all(
    entries
      .filter((entry) => /\.(?:ts|tsx)$/.test(entry))
      .map((entry) => readFile(join("apps/web", entry), "utf8")),
  );
  const runtime = sources.join("\n");
  assert.doesNotMatch(runtime, /@fio\/database|withTenantTransaction/);
  assert.match(runtime, /@fio\/cloud\/control/);
});
