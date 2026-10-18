import { spawn } from "node:child_process";
import { readdir, writeFile, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const demoRoot = path.join(root, "apps/desktop-demo");
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" };
// This build has its own static routes, no API routes, and no managed identity.
// Never inline an operator's Firebase or commercial configuration into the demo.
for (const key of Object.keys(env)) if (/^(NEXT_PUBLIC_|FIO_|FIOS_|FIREBASE_|FIRESTORE_|GOOGLE_APPLICATION_CREDENTIALS)/.test(key)) delete env[key];
const builder = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "build"], { cwd: demoRoot, env, stdio: "inherit" });
const exitCode = await new Promise((resolve, reject) => { builder.once("error", reject); builder.once("exit", resolve); });
if (exitCode !== 0) throw new Error("Offline sample workspace build failed");
const output = path.join(demoRoot, "out");
const assets = [];
async function scan(folder, prefix = "") {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const relative = `${prefix}${entry.name}`;
    if (entry.isSymbolicLink()) throw new Error("Symbolic links are not allowed in demo assets");
    if (entry.isDirectory()) await scan(path.join(folder, entry.name), `${relative}/`);
    else {
      if (/^(api\/)|\.(?:map|pem|key)$|(?:^|\/)\.env/.test(relative)) throw new Error("Unexpected private or server asset in demo output");
      const bytes = await readFile(path.join(folder, entry.name));
      if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|sk_(?:test|live)_[A-Za-z0-9]{12,}/.test(bytes.toString("utf8"))) throw new Error("Credential material found in demo output");
      assets.push({ path: relative, sha256: createHash("sha256").update(bytes).digest("hex") });
    }
  }
}
await scan(output);
await writeFile(path.join(demoRoot, "demo-assets.json"), JSON.stringify({ kind: "synthetic_offline_demo", assets }, null, 2));
console.log(`Offline FI/OS sample workspace: ${assets.length} static assets; no application server required.`);
