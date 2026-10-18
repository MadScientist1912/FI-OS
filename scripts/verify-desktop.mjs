import assert from "node:assert/strict";
import { _electron as electron, expect } from "@playwright/test";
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
  await page.waitForSelector('#connection-title:text("Live service is not set up yet")');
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
  await expect(page.getByRole('button', { name: 'Open sample workspace →' })).toBeEnabled();
  await expect(page.getByText('Works offline · Sample data only · No subscription required')).toBeVisible();
  // Electron does not support Target.createTarget. This page has no frames;
  // axe's supported single-page mode runs the same rule checks in place.
  const accessibility = await new AxeBuilder({ page }).setLegacyMode().analyze();
  assert.deepEqual(accessibility.violations, []);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  const screenshot = path.join(root, ".local/screenshots/fios-desktop-activation.png");
  await mkdir(path.dirname(screenshot), { recursive: true });
  await page.screenshot({ path: screenshot, fullPage: true });

  await application.context().setOffline(true);
  const sampleOpened = application.waitForEvent('window');
  await page.getByRole('button', { name: 'Open sample workspace →' }).click();
  const sample = await sampleOpened;
  const pageErrors = [];
  sample.on('pageerror', (error) => pageErrors.push(error.message));
  await expect(sample.getByRole('heading', { name: 'Your review portfolio' })).toBeVisible();
  await expect(sample.getByText('OFFLINE SAMPLE WORKSPACE', { exact: true })).toBeVisible();
  assert.match(sample.url(), /^fios-demo:\/\/app\/dashboard\//);
  assert.equal(await sample.evaluate(() => typeof window.require), 'undefined');
  assert.equal(await sample.evaluate(() => typeof window.fios), 'undefined');
  await sample.getByRole('link', { name: 'Clients', exact: true }).click();
  await expect(sample.getByRole('heading', { name: 'Client workspaces' })).toBeVisible();
  await sample.getByRole('link', { name: 'Synthetic Trading Ltd', exact: true }).click();
  await expect(sample.getByRole('heading', { name: 'Synthetic Trading Ltd', exact: true })).toBeVisible();
  for (const name of ['Overview', 'Evidence', 'Control', 'Assess', 'Investigate', 'Exports', 'Audit', 'Settings']) await expect(sample.getByRole('link', { name, exact: true })).toBeVisible();
  await sample.getByRole('link', { name: 'Evidence', exact: true }).click();
  await sample.getByRole('button', { name: /Bank transaction/ }).click();
  await expect(sample.getByRole('dialog', { name: 'Bank transaction' })).toBeVisible();
  await sample.getByRole('button', { name: 'Close source drawer' }).click();
  await sample.getByRole('link', { name: 'Control', exact: true }).click();
  await sample.getByRole('button', { name: 'Accept proposal', exact: true }).click();
  await sample.getByRole('button', { name: 'Confirm preview action' }).click();
  await expect(sample.getByRole('button', { name: /Recorded in preview/ }).first()).toBeVisible();
  await sample.evaluate(() => window.scrollTo(0, 0));
  await sample.screenshot({ path: path.join(root, '.local/screenshots/fios-desktop-offline-control.png'), fullPage: true });
  await sample.getByRole('link', { name: 'Assess', exact: true }).click();
  await expect(sample.getByRole('heading', { name: 'Synthetic Trading Ltd', exact: true })).toBeVisible();
  await sample.getByRole('link', { name: 'Investigate', exact: true }).click();
  await expect(sample.getByRole('heading', { name: 'Synthetic Trading Ltd', exact: true })).toBeVisible();
  await sample.getByRole('link', { name: 'Exports', exact: true }).click();
  const sampleExport = path.join(profile, 'synthetic-export-example.json');
  // Electron owns native downloads rather than Playwright's browser download
  // target. Capture its real DownloadItem and save only into this test profile.
  await application.evaluate(({ app, session }, target) => {
    app.fiosDownloadProbe = { state: 'waiting' };
    app.fiosSampleRequestFailures = [];
    const sampleSession = session.fromPartition('fios-offline-demo');
    sampleSession.webRequest.onErrorOccurred((details) => app.fiosSampleRequestFailures.push({ url: details.url, error: details.error }));
    sampleSession.once('will-download', (_event, item) => {
      app.fiosDownloadProbe = { state: 'started', filename: item.getFilename() };
      item.setSavePath(target);
      item.once('done', (_done, state) => { app.fiosDownloadProbe.state = state; });
    });
  }, sampleExport);
  await sample.getByRole('button', { name: 'Download synthetic sample' }).click();
  try {
    await expect.poll(() => application.evaluate(({ app }) => app.fiosDownloadProbe), { timeout: 10000 }).toEqual({ state: 'completed', filename: 'synthetic-export-example.json' });
  } catch (error) {
    console.error(JSON.stringify({ pageErrors, failedRequests: await application.evaluate(({ app }) => app.fiosSampleRequestFailures), origin: await sample.evaluate(() => location.origin) }));
    throw error;
  }
  assert.equal(JSON.parse(await readFile(sampleExport, 'utf8')).demonstrationOnly, true);
  await sample.getByLabel('View as').selectOption('auditor');
  await sample.getByRole('link', { name: 'Portfolio', exact: true }).click();
  await expect(sample.getByRole('link', { name: 'Create client workspace' })).toHaveCount(0);
  await expect(sample.getByText('View approved records only', { exact: true })).toBeVisible();
  const deniedApi = await sample.evaluate(() => fetch('/api/v1/workspaces').then((response) => response.status));
  assert.equal(deniedApi, 404);
  const remoteDenied = await sample.evaluate(() => fetch('https://example.com').then(() => false, () => true));
  assert.equal(remoteDenied, true);
  const sampleAccessibility = await new AxeBuilder({ page: sample }).setLegacyMode().withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  assert.deepEqual(sampleAccessibility.violations, []);
  assert.deepEqual(pageErrors, []);
  await writeFile(path.join(root, ".local/reports/fios-desktop-smoke.json"), JSON.stringify({ passed: true, scope: "packaged_unsigned_windows_preview", version: receipt.version,
    checks: ["real Windows executable launch", "local activation UI", "isolated sandboxed renderer", "no Node or process exposed", "installation UUID", "unset service blocks live opening/import/payment", "sample opens while network is emulated offline", "clients and all workspace tabs", "evidence source drawer", "review confirmation", "synthetic report download", "auditor restrictions", "no managed API or external network in sample", "activation and sample accessibility"], screenshot, createdAt: new Date().toISOString() }, null, 2));
  console.log("FI/OS packaged Windows preview smoke test passed.");
} finally { await application.close(); }
