// Shared fail-closed policy for R-03A preflight and rollback scripts.
// No script runs against production unless an explicit target flag and a
// matching approval environment value are both present.
export const PRODUCTION_PROJECT_REF = "ckdcdelruphylesnmwjv";
export const PRODUCTION_DIRECT_HOST = `db.${PRODUCTION_PROJECT_REF}.supabase.co`;
export const APPROVAL = {
  preflight: "R03A-PREFLIGHT-APPROVED",
  restore: "R03A-ISOLATED-RESTORE-APPROVED",
  rollbackProduction: "R03A-PRODUCTION-ROLLBACK-APPROVED",
};

export function redactConnection(meta) {
  return {
    host: meta.host,
    port: meta.port,
    database: meta.database,
    user: meta.projectRef ? `postgres.${meta.projectRef}` : "postgres",
    sslmode: meta.sslmode,
  };
}

export function parseDatabaseUrl(raw) {
  if (typeof raw !== "string" || raw.trim() === "") {
    throw new Error("Database URL environment variable is missing.");
  }
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Database URL is not valid.");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("Database URL must use postgres:// or postgresql://.");
  }
  if (!url.hostname || !url.username || !url.password || !url.pathname || url.pathname === "/") {
    throw new Error("Database URL must include host, user, password and database.");
  }
  const sslmode = (url.searchParams.get("sslmode") || "").toLowerCase();
  if (!["require", "verify-ca", "verify-full"].includes(sslmode)) {
    throw new Error("Database URL must set sslmode=require, verify-ca or verify-full.");
  }
  const port = Number(url.port || 5432);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Database URL has an invalid port.");
  }
  const host = url.hostname.toLowerCase();
  let projectRef = null;
  if (host === PRODUCTION_DIRECT_HOST) {
    projectRef = PRODUCTION_PROJECT_REF;
  } else if (host.endsWith(".pooler.supabase.com")) {
    const match = url.username.match(/^postgres\.([a-z0-9]+)$/);
    projectRef = match ? match[1] : null;
  }
  return {
    host,
    port,
    user: url.username,
    password: url.password,
    database: decodeURIComponent(url.pathname.replace(/^\//, "")),
    sslmode,
    projectRef,
    isProduction: projectRef === PRODUCTION_PROJECT_REF,
  };
}

export function assertProductionSource(meta) {
  if (!meta.isProduction) {
    throw new Error("Refusing source connection: host does not identify project ckdcdelruphylesnmwjv.");
  }
  if (meta.port === 6543) {
    throw new Error("Refusing transaction pooler port 6543. Use a direct or session connection.");
  }
  if (meta.database !== "postgres") {
    throw new Error("Refusing source connection: database must be postgres.");
  }
  if (meta.host !== PRODUCTION_DIRECT_HOST) {
    // Documented session pooler is accepted only with the project-scoped user.
    const userProjectRef = meta.user.startsWith("postgres.") ? meta.user.slice("postgres.".length) : "";
    if (userProjectRef !== PRODUCTION_PROJECT_REF) {
      throw new Error("Refusing source connection: pooler user is not scoped to the Citiviser project.");
    }
  }
  return meta;
}

export function assertIsolatedRestore(meta) {
  if (meta.isProduction) throw new Error("Refusing to use a production database as the restore target.");
  const host = meta.host.replace(/^\[|\]$/g, "");
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) {
    throw new Error("Restore target must be a local isolated PostgreSQL host.");
  }
  if (!meta.database.startsWith("citiviser_r03a_")) {
    throw new Error("Restore database name must start with citiviser_r03a_.");
  }
  return meta;
}

export function requireApproval(env, scope) {
  const expected = APPROVAL[scope];
  if (!expected) throw new Error(`Unknown approval scope: ${scope}`);
  if (env[`CITIVISER_R03_${scope === "rollbackProduction" ? "ROLLBACK" : scope.toUpperCase()}_APPROVAL`] !== expected) {
    throw new Error(`Refusing ${scope}: required explicit approval value is not set.`);
  }
}

export function requireBackupEvidence(env, existsSync, readFileSync) {
  const sha = (env.CITIVISER_R03_BACKUP_SHA256 || "").trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(sha)) {
    throw new Error("Refusing preflight: CITIVISER_R03_BACKUP_SHA256 must be a 64-character SHA-256.");
  }
  const evidencePath = env.CITIVISER_R03_RESTORE_EVIDENCE;
  if (!evidencePath || !existsSync(evidencePath)) {
    throw new Error("Refusing preflight: restore evidence file is missing.");
  }
  let evidence;
  try {
    evidence = JSON.parse(readFileSync(evidencePath, "utf8"));
  } catch {
    throw new Error("Refusing preflight: restore evidence is not valid JSON.");
  }
  if (evidence?.restoreVerified !== true || evidence?.dumpSha256 !== sha) {
    throw new Error("Refusing preflight: restore evidence does not confirm this backup checksum.");
  }
  return evidence;
}

export const ROLLBACKS = {
  "0007_revoke_unsafe_client_grants": {
    transactional: true,
    reversible: false,
    dataLossPossible: false,
    backupRequired: true,
    sqlFile: null,
    note: "Do not re-grant broad anon/authenticated access. Restore the approved pre-migration backup if 0007 must be undone.",
  },
  "0008_admin_lead_queue_index": {
    transactional: true,
    reversible: true,
    dataLossPossible: false,
    backupRequired: false,
    sqlFile: "0008.sql",
    note: "Drops the admin queue index. No table data changes.",
  },
  "0009_restore_relational_integrity_constraints": {
    transactional: true,
    reversible: true,
    dataLossPossible: false,
    backupRequired: true,
    sqlFile: "0009.sql",
    note: "Drops the 18 added constraints and 10 supporting indexes. No rows are deleted, but referential integrity is lost; use a restored copy first.",
  },
  "0010_revoke_unneeded_postgrest_privileges": {
    transactional: false,
    reversible: false,
    dataLossPossible: false,
    backupRequired: true,
    sqlFile: null,
    note: "Do not recreate broad Data API grants with SQL. Restore the approved pre-migration backup if 0010 must be undone.",
  },
  "0011_public_directory_index": {
    transactional: false,
    reversible: true,
    dataLossPossible: false,
    backupRequired: false,
    sqlFile: "0011.sql",
    note: "Drops the concurrent public directory index. No table data changes.",
  },
};

export function rollbackFor(operation) {
  if (!Object.prototype.hasOwnProperty.call(ROLLBACKS, operation)) {
    throw new Error(`Unknown migration operation: ${operation}`);
  }
  return ROLLBACKS[operation];
}
