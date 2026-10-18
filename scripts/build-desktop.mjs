import { mkdir, readFile, writeFile, copyFile, stat, cp } from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import { createHash, createPublicKey } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { packager } from "@electron/packager";
import archiver from "archiver";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const desktop = path.join(root, "apps/desktop");
const sourceConfig = JSON.parse(await readFile(path.join(desktop, "desktop.config.json"), "utf8"));
const require = createRequire(import.meta.url);
const { validateConfig } = require("../apps/desktop/policy.cjs");
if (sourceConfig.channel !== "preview") throw new Error("This builder produces unsigned previews only. Configure release signing before a stable customer build.");
if (Object.keys(sourceConfig.licensePublicKeys ?? {}).length) {
  for (const value of Object.values(sourceConfig.licensePublicKeys)) {
    if (!value.startsWith("-----BEGIN PUBLIC KEY-----") || createPublicKey(value).asymmetricKeyType !== "ed25519") throw new Error("Only Ed25519 public verification keys may be packaged");
  }
  if (!validateConfig(sourceConfig)) throw new Error("Complete the public desktop endpoints before a configured preview build");
}
const manifest = JSON.parse(await readFile(path.join(desktop, "package.json"), "utf8"));
const electronVersion = JSON.parse(await readFile(path.join(root, "node_modules/electron/package.json"), "utf8")).version;
const stage = path.join(root, ".local", `desktop-stage-${Date.now()}`);
const output = path.join(root, ".local/desktop-releases");
const allowed = ["main.cjs", "preload.cjs", "policy.cjs", "demo-policy.cjs", "desktop.config.json", "renderer/index.html", "renderer/setup.css", "renderer/setup.js"];
for (const relative of allowed) {
  const data = await readFile(path.join(desktop, relative));
  if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|sk_(?:test|live)_[A-Za-z0-9]{12,}/.test(data.toString("utf8"))) throw new Error("A secret was found in a desktop input; packaging blocked");
  const target = path.join(stage, "apps/desktop", relative);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, data);
}
await mkdir(path.join(stage, "packages/licensing/src"), { recursive: true });
await copyFile(path.join(root, "packages/licensing/src/license.mjs"), path.join(stage, "packages/licensing/src/license.mjs"));
const demoRoot = path.join(root, 'apps/desktop-demo');
const demoManifest = JSON.parse(await readFile(path.join(demoRoot, 'demo-assets.json'), 'utf8'));
if (demoManifest.kind !== 'synthetic_offline_demo' || !demoManifest.assets.some((asset) => asset.path === 'dashboard/index.html')) throw new Error('Build the bundled offline sample workspace first');
for (const asset of demoManifest.assets) {
  const relative = path.relative(path.join(demoRoot, 'out'), path.resolve(demoRoot, 'out', asset.path));
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Demo asset escaped the static output');
  const bytes = await readFile(path.join(demoRoot, 'out', asset.path));
  if (createHash('sha256').update(bytes).digest('hex') !== asset.sha256) throw new Error('Demo assets changed since their build; rebuild the sample workspace');
}
await cp(path.join(demoRoot, 'out'), path.join(stage, 'apps/desktop-demo/out'), { recursive: true });
await copyFile(path.join(demoRoot, 'demo-assets.json'), path.join(stage, 'apps/desktop-demo/demo-assets.json'));
await writeFile(path.join(stage, "package.json"), JSON.stringify({ name: "fios-desktop", productName: "FI/OS", author: "FI/OS", version: manifest.version,
  description: manifest.description, main: "apps/desktop/main.cjs", private: true }));
await mkdir(output, { recursive: true });
const bundles = await packager({ dir: stage, out: path.join(root, ".local/desktop-bundles", path.basename(stage)), name: "FIOS", platform: "win32", arch: "x64",
  electronVersion, asar: true, prune: false, overwrite: false, download: { cacheRoot: path.join(root, ".local/electron-cache") },
  appVersion: manifest.version, buildVersion: "0.2.0.2", appCopyright: "FI/OS",
  win32metadata: { FileDescription: "FI/OS Desktop Preview", ProductName: "FI/OS", InternalName: "FIOS" } });
const bundle = bundles[0];
const readme = `FI/OS Desktop Preview ${manifest.version}\r\n\r\nClose the old FI/OS window before opening this update.\r\nWindows 64-bit. Extract this entire archive and open FIOS.exe.\r\nClick OPEN SAMPLE WORKSPACE to use the interactive bundled demo.\r\nThe sample works OFFLINE, with no subscription, server or sign-in.\r\nNo Node.js, Docker or command-line installation is needed.\r\n\r\nThe demo contains synthetic records only. Actions change the current\r\npreview session; closing the app resets them. Do not use client data.\r\n\r\nYour internet connection does not configure a live FI/OS service.\r\nLive subscription, licence import and firm sign-in remain unavailable\r\nuntil the secure backend, Microsoft tenant and payment service are set up.\r\nLive client work still requires an internet connection, a subscription,\r\nMicrosoft sign-in and the required second factor.\r\n\r\nThe package has no Firebase administrator key, Stripe secret or private\r\nlicence signing key. It is an unsigned preview, not a customer release.\r\nDo not bypass organisational security controls to run this preview.\r\nElectron/Chromium licences are included beside the executable.\r\n`;
await writeFile(path.join(bundle, "START-HERE.txt"), readme);
const filename = `FIOS-${manifest.version}-Windows-x64-preview.zip`;
const archivePath = path.join(output, filename);
const archive = archiver("zip", { zlib: { level: 6 } });
await new Promise((resolve, reject) => {
  const stream = createWriteStream(archivePath, { flags: "wx" });
  stream.on("close", resolve); stream.on("error", reject); archive.on("error", reject);
  archive.pipe(stream); archive.directory(bundle, "FIOS"); void archive.finalize();
});
const hash = createHash("sha256");
for await (const chunk of createReadStream(archivePath)) hash.update(chunk);
const receipt = { product: "FI/OS", version: manifest.version, channel: "preview", platform: "win32", arch: "x64", electronVersion,
  file: filename, bytes: (await stat(archivePath)).size, sha256: hash.digest("hex"), windowsSigningVerified: false,
  salesReady: false, backendConfigured: validateConfig(sourceConfig), offlineDemoIncluded: true, bundlePath: bundle, createdAt: new Date().toISOString() };
await writeFile(path.join(output, `${filename}.manifest.json`), JSON.stringify(receipt, null, 2));
await writeFile(path.join(output, `${filename}.sha256`), `${receipt.sha256}  ${filename}\n`);
console.log(JSON.stringify({ archivePath, receipt }, null, 2));
