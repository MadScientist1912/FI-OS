import assert from "node:assert/strict";
import { _electron as electron } from "@playwright/test";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const folder = path.join(root, ".local/desktop-releases");
const manifests = (await readdir(folder)).filter((name) => name.endsWith(".manifest.json")).sort();
if (!manifests.length) throw new Error("Build the desktop preview before its smoke test");
const receipt = JSON.parse(await readFile(path.join(folder, manifests.at(-1)), "utf8"));
const profile = path.join(root, ".local", `desktop-test-profile-${Date.now()}`);
await mkdir(profile, { recursive: true });
const application = await electron.launch({ executablePath: path.join(receipt.bundlePath, "FIOS.exe"), args: [`--user-data-dir=${profile}`], timeout: 45000 });
try {
  const page = await application.firstWindow();
  await page.waitForSelector('#connection-title:text("Service setup pending")');
  assert.equal(await page.title(), "FI/OS — Subscription & activation");
  const state = await page.evaluate(() => ({ hasNode: typeof window.require !== "undefined", hasProcess: typeof window.process !== "undefined",
    portalDisabled: document.getElementById("portal").disabled, openDisabled: document.getElementById("open-product").disabled,
    importDisabled: document.getElementById("import-license").disabled, installationId: document.getElementById("installation-id").value }));
  assert.equal(state.hasNode, false); assert.equal(state.hasProcess, false);
  assert.equal(state.portalDisabled, true); assert.equal(state.openDisabled, true); assert.equal(state.importDisabled, true);
  assert.match(state.installationId, /^[a-f0-9-]{36}$/);
  const preferences = await application.evaluate(({ BrowserWindow, app }) => ({
    preferences: BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences(), profile: app.getPath('userData'),
  }));
  assert.equal(preferences.preferences.nodeIntegration, false);
  assert.equal(preferences.preferences.contextIsolation, true);
  assert.equal(preferences.preferences.sandbox, true);
  assert.equal(preferences.preferences.webSecurity, true);
  assert.equal(path.resolve(preferences.profile), path.resolve(profile));
  assert.equal(await page.evaluate(() => window.fios.openProduct().then((result) => result.ok)), false);
  assert.equal(await page.evaluate(() => window.fios.openPortal().then((result) => result.ok)), false);
  // Electron does not support Target.createTarget. This page has no frames;
  // axe's supported single-page mode runs the same rule checks in place.
  const accessibility = await new AxeBuilder({ page }).setLegacyMode().analyze();
  assert.deepEqual(accessibility.violations, []);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  const screenshot = path.join(root, ".local/screenshots/fios-desktop-activation.png");
  await mkdir(path.dirname(screenshot), { recursive: true });
  await page.screenshot({ path: screenshot, fullPage: true });
  await writeFile(path.join(root, ".local/reports/fios-desktop-smoke.json"), JSON.stringify({ passed: true, scope: "packaged_unsigned_windows_preview", version: receipt.version,
    checks: ["real Windows executable launch", "local activation UI", "isolated sandboxed renderer", "no Node or process exposed", "stable installation UUID", "unset service blocks opening/import/payment"], screenshot, createdAt: new Date().toISOString() }, null, 2));
  console.log("FI/OS packaged Windows preview smoke test passed.");
} finally { await application.close(); }
