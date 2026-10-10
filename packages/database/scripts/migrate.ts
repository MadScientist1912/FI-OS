import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Pool } from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required");

const migrationDirectory = path.resolve(
  process.cwd(),
  "packages/database/migrations",
);
const files = (await readdir(migrationDirectory))
  .filter((file) => file.endsWith(".sql"))
  .sort();
const pool = new Pool({ connectionString });

try {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`);
  const applied = await pool.query<{ version: string }>(
    "SELECT version FROM schema_migrations",
  );
  const versions = new Set(applied.rows.map((row) => row.version));

  for (const file of files) {
    const version = path.basename(file, ".sql");
    if (versions.has(version)) continue;
    await pool.query(
      await readFile(path.join(migrationDirectory, file), "utf8"),
    );
    console.log(`Applied ${version}`);
  }
} finally {
  await pool.end();
}
