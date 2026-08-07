// scripts/trigger-remote-migration.ts
//
// CLI to trigger the remote migration endpoints. Runs locally with
// NEXT_PUBLIC_SITE_URL and CRON_SECRET, makes HTTPS calls to the
// deployed Vercel functions, and prints the JSON report.
//
// Usage:
//   NEXT_PUBLIC_SITE_URL=https://citiviser.com CRON_SECRET=xxx \
//     npx tsx scripts/trigger-remote-migration.ts status
//   NEXT_PUBLIC_SITE_URL=https://citiviser.com CRON_SECRET=xxx \
//     npx tsx scripts/trigger-remote-migration.ts migrate
//   NEXT_PUBLIC_SITE_URL=https://citiviser.com CRON_SECRET=xxx \
//     npx tsx scripts/trigger-remote-migration.ts invite
//   NEXT_PUBLIC_SITE_URL=https://citiviser.com CRON_SECRET=xxx \
//     npx tsx scripts/trigger-remote-migration.ts all
//
// Or set the env vars in .env and run:
//     npx tsx scripts/trigger-remote-migration.ts all

const BASE = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const SECRET = process.env.CRON_SECRET;

if (!SECRET) {
  console.error("CRON_SECRET is not set. Add it to .env or pass it inline.");
  process.exit(1);
}

const cmd = process.argv[2] ?? "all";

async function hit(path: string) {
  const url = `${BASE}${path}${path.includes("?") ? "&" : "?"}secret=${encodeURIComponent(SECRET!)}`;
  console.log(`\n→ GET ${url}`);
  const res = await fetch(url, { method: "GET", headers: { "x-cron-secret": SECRET! } });
  const text = await res.text();
  let body: any;
  try { body = JSON.parse(text); } catch { body = text; }
  console.log(`← ${res.status}`);
  console.log(JSON.stringify(body, null, 2));
  if (!res.ok) process.exit(1);
  return body;
}

async function main() {
  if (cmd === "status" || cmd === "all") {
    const status = await hit("/api/admin/db-status");
    if (cmd === "all" && status?.authLinkage?.totalUsers === 0) {
      console.error("\n✗ No users in DB yet. Aborting migrate+invite.");
      process.exit(1);
    }
  }
  if (cmd === "apply") await hit("/api/admin/run-migrations");
  if (cmd === "migrate" || cmd === "all") await hit("/api/admin/migrate-from-firebase");
  if (cmd === "invite"  || cmd === "all") await hit("/api/admin/invite-to-supabase");
  if (cmd === "status" || cmd === "apply") { /* already done */ }
  else { await hit("/api/admin/db-status"); }
}

main().catch((err) => { console.error("✗", err); process.exit(1); });
