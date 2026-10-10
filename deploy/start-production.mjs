import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { validateProductionConfig } from "./production-config.mjs";

let built;
try {
  built = JSON.parse(await readFile("fios-build-config.json", "utf8"));
} catch {
  console.error("FI/OS startup blocked: browser build configuration is missing or invalid");
  process.exit(1);
}
const result = validateProductionConfig(process.env, built);
if (!result.configured) {
  console.error(JSON.stringify(result));
  process.exit(1);
}
const server = spawn(process.execPath, ["apps/web/server.js"], { stdio: "inherit" });
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => server.kill(signal));
server.on("error", () => {
  console.error("FI/OS production server could not start");
  process.exitCode = 1;
});
server.on("exit", (code) => { process.exitCode = code ?? 1; });
