import { validateProductionConfig } from "../deploy/production-config.mjs";

const result = validateProductionConfig(process.env);
console.log(JSON.stringify(result, null, 2));
if (!result.configured) process.exitCode = 1;
