// Ready-to-review operation-specific rollback runner.
// Default: refuses everything. Requires an explicit --operation, an explicit
// target, a matching approval token, and a psql client. Credentials are passed
// only through PG* environment variables, never process arguments.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseDatabaseUrl,
  assertProductionSource,
  assertIsolatedRestore,
  requireApproval,
  rollbackFor,
  redactConnection,
} from "./policy.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);

function arg(name) {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
}
function fail(message) {
  console.error(`REFUSED: ${message}`);
  process.exit(2);
}

try {
  const operation = arg("--operation");
  const target = arg("--target");
  if (!operation) fail("--operation is required. No default operation exists.");
  const info = rollbackFor(operation);
  if (!info.reversible) fail(info.note);
  if (!info.sqlFile) fail("operation has no executable inverse SQL");
  if (!["isolated", "production"].includes(target)) {
    fail("--target must be isolated or production; default is refuse.");
  }

  let raw;
  let meta;
  if (target === "isolated") {
    requireApproval(process.env, "restore");
    raw = process.env.CITIVISER_R03_RESTORE_DATABASE_URL;
    meta = assertIsolatedRestore(parseDatabaseUrl(raw));
  } else {
    if (!argv.includes("--allow-production-rollback")) {
      fail("production rollback needs --allow-production-rollback and separate approval.");
    }
    requireApproval(process.env, "rollbackProduction");
    raw = process.env.CITIVISER_R03_SOURCE_DATABASE_URL;
    meta = assertProductionSource(parseDatabaseUrl(raw));
  }

  console.log(`Rollback ${operation} target:`, redactConnection(meta));
  if (argv.includes("--dry-run")) {
    console.log(readFileSync(path.join(here, "rollbacks", info.sqlFile), "utf8"));
    process.exit(0);
  }
  if (target === "production" && !argv.includes("--execute-approved-rollback")) {
    fail("production rollback also needs --execute-approved-rollback.");
  }

  const sqlPath = path.join(here, "rollbacks", info.sqlFile);
  const psqlArgs = ["-X", "-v", "ON_ERROR_STOP=1", "-f", sqlPath];
  if (info.transactional) psqlArgs.unshift("--single-transaction");
  const result = spawnSync("psql", psqlArgs, {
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
  });
  if (result.error) fail("psql could not start.");
  process.exit(result.status ?? 1);
} catch (err) {
  fail(err instanceof Error ? err.message : "policy check failed");
}
