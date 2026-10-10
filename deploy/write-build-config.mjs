import { writeFile } from "node:fs/promises";
import { publicKeys } from "./production-config.mjs";

const values = Object.fromEntries(publicKeys.map((key) => [key, process.env[key] ?? ""]));
const missing = publicKeys.filter((key) => !values[key]);
if (missing.length) throw new Error(`Missing browser build configuration: ${missing.join(", ")}`);
await writeFile("fios-build-config.json", JSON.stringify(values));
