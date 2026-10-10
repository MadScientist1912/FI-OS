import { readFile, writeFile } from "node:fs/promises";
import { cloudRunService } from "../deploy/cloud-run-service.mjs";

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error("Usage: node scripts/render-cloud-run.mjs PRIVATE_CONFIG_PATH OUTPUT_PATH");
const config = JSON.parse(await readFile(input, "utf8"));
const service = cloudRunService(config);
await writeFile(output, JSON.stringify(service, null, 2) + "\n");
console.log("Cloud Run manifest written for review. No resources were created; no IAM bindings were changed.");
