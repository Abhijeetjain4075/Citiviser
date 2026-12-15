// Ready-to-review R-03A preflight runner.
// Default: refuses to run. Requires explicit approval token, backup checksum,
// restore evidence and --execute-approved-preflight. Never prints credentials
// or SQL row values. Passes connection fields through PG* env vars only.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseDatabaseUrl,
  assertProductionSource,
  requireApproval,
  requireBackupEvidence,
  redactConnection,
} from "./policy.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = new Set(process.argv.slice(2));

function fail(message) {
  console.error(`REFUSED: ${message}`);
  process.exit(2);
}

try {
  if (!args.has("--execute-approved-preflight")) {
    fail("default mode is refuse. Pass --execute-approved-preflight after approval.");
  }
  requireApproval(process.env, "preflight");
  const raw = process.env.CITIVISER_R03_SOURCE_DATABASE_URL;
  const meta = assertProductionSource(parseDatabaseUrl(raw));
  requireBackupEvidence(process.env, existsSync, readFileSync);
  if (!process.env.CITIVISER_R03_BACKUP_SHA256) fail("backup checksum missing");

  console.log("R03A preflight target:", redactConnection(meta));
  const result = spawnSync(
    "psql",
    ["-X", "-v", "ON_ERROR_STOP=1", "-f", path.join(here, "preflight.sql")],
    {
      env: {
        ...process.env,
        PGHOST: meta.host,
        PGPORT: String(meta.port),
        PGUSER: meta.user,
        PGPASSWORD: meta.password,
        PGDATABASE: meta.database,
        PGSSLMODE: meta.sslmode,
      },
      stdio: "inherit",
    },
  );
  if (result.error) fail("psql could not start. Install the PostgreSQL 17 client or run from the approved host.");
  process.exit(result.status ?? 1);
} catch (err) {
  fail(err instanceof Error ? err.message : "policy check failed");
}
