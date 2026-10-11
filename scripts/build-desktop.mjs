import { mkdir, readFile, writeFile, copyFile, stat } from "node:fs/promises";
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
const allowed = ["main.cjs", "preload.cjs", "policy.cjs", "desktop.config.json", "renderer/index.html", "renderer/setup.css", "renderer/setup.js"];
for (const relative of allowed) {
  const data = await readFile(path.join(desktop, relative));
  if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|sk_(?:test|live)_[A-Za-z0-9]{12,}/.test(data.toString("utf8"))) throw new Error("A secret was found in a desktop input; packaging blocked");
  const target = path.join(stage, "apps/desktop", relative);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, data);
}
await mkdir(path.join(stage, "packages/licensing/src"), { recursive: true });
await copyFile(path.join(root, "packages/licensing/src/license.mjs"), path.join(stage, "packages/licensing/src/license.mjs"));
await writeFile(path.join(stage, "package.json"), JSON.stringify({ name: "fios-desktop", productName: "FI/OS", author: "FI/OS", version: manifest.version,
  description: manifest.description, main: "apps/desktop/main.cjs", private: true }));
await mkdir(output, { recursive: true });
const bundles = await packager({ dir: stage, out: path.join(root, ".local/desktop-bundles", path.basename(stage)), name: "FIOS", platform: "win32", arch: "x64",
  electronVersion, asar: true, prune: false, overwrite: false, download: { cacheRoot: path.join(root, ".local/electron-cache") },
  appVersion: manifest.version, buildVersion: "0.2.0.1", appCopyright: "FI/OS",
  win32metadata: { FileDescription: "FI/OS Desktop Preview", ProductName: "FI/OS", InternalName: "FIOS" } });
const bundle = bundles[0];
const readme = `FI/OS Desktop Preview ${manifest.version}\r\n\r\nWindows 64-bit. Extract this entire archive and open FIOS.exe.\r\nNo Node.js, Docker or command-line installation is needed.\r\n\r\nThis unsigned preview shows the subscription/activation interface.\r\nIt cannot connect to client workspaces or collect payments while the\r\nsecure service, Microsoft tenant and Stripe test account are unconfigured.\r\nDo not use this preview with client data.\r\n\r\nThe desktop app requires an online FI/OS service. It contains no Firebase\r\nadministrator key, Stripe secret or private licence signing key.\r\nThe Microsoft account and required 2FA remain necessary after activation.\r\n\r\nA customer release needs publisher code signing and hosted acceptance.\r\nDo not bypass organisational security controls to run this preview.\r\n\r\nElectron/Chromium licences are included beside the executable.\r\n`;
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
  salesReady: false, backendConfigured: validateConfig(sourceConfig), bundlePath: bundle, createdAt: new Date().toISOString() };
await writeFile(path.join(output, `${filename}.manifest.json`), JSON.stringify(receipt, null, 2));
await writeFile(path.join(output, `${filename}.sha256`), `${receipt.sha256}  ${filename}\n`);
console.log(JSON.stringify({ archivePath, receipt }, null, 2));
