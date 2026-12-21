> **Provenance:** External read-only audit of the live Supabase project, produced by an AI agent on 21 December 2026 and supplied by the project owner. Saved here unchanged for the record. This chat did not repeat the live queries and did not change production. See `EXTERNAL_AUDIT_REVIEW_NOTES_2026-12-21.md`.

# Citiviser Supabase — independent live-project audit

Audit date: 21 December 2026. Target: `Citiviser` — `ckdcdelruphylesnmwjv`. Audit mode: read-only, independent verification.

I have connected to the actual Supabase Management and Database interfaces, rather than relying solely on the previous repository audit.

## 1. Production project identity

Citiviser — Supabase production project — ACTIVE_HEALTHY

| Attribute | Live result |
| --- | --- |
| Project reference | ckdcdelruphylesnmwjv |
| Organization | Atlas |
| Organization ID | jvzcwqqfapxfhlxeclmz |
| Region | ap-northeast-2 (Seoul) |
| PostgreSQL | 17.6.1.155 |
| Database host | db.ckdcdelruphylesnmwjv.supabase.co |
| Project URL | https://ckdcdelruphylesnmwjv.supabase.co |
| Project status | ACTIVE_HEALTHY |

The project name, ID, region and engine were independently returned by the organization project inventory and the project-detail endpoint.

I also checked the organization's other projects. The staging project `Citiviser-Free-Staging` (`rbvwlvvnznndtrmlrxeb`) is currently inactive. It must not be mistaken for production.

Important distinction: an `ACTIVE_HEALTHY` status confirms project availability, not application correctness, security, backup readiness or recovery capability.

## 2. Initial live findings

The current Supabase issue checks returned:

**Security** — 1 warning: Leaked Password Protection Disabled.

Supabase reports that compromised-password checking through Have I Been Pwned is disabled. This is a current Auth security finding, not merely a historical report.

**Performance** — 18 findings: Supabase reports 18 unused indexes. These are advisory findings, not 18 confirmed defects. Some indexes may be intended for future workloads, constraints or infrequent administrative operations.

**Health checks** — no findings returned.

The live MCP Edge Function is also confirmed:

| Attribute | Current value |
| --- | --- |
| Function | mcp |
| Status | ACTIVE |
| Deployed version | 17 |
| JWT gateway verification | Disabled |
| Entrypoint | index.ts |
| Import map | Enabled |

The disabled gateway JWT verification is not automatically a vulnerability: the function must perform its own authentication when configured this way. I will independently examine its actual authentication and authorization implementation before making that determination.

## 3. Critical identity-integrity finding

**Critical — confirmed against live PostgreSQL**

The production identity problem is more severe than the earlier audit summary alone communicates.

I executed aggregate-only SQL against the production database, without retrieving individual customer identities.

- **12** profiles claiming one identical Supabase UID. One duplicate UID group, with 11 extra claims.
- **13** total profiles.
- **2** canonical profiles.
- **11** profiles without matching Auth users.
- **3** Auth users without canonical profiles.

| Additional integrity check | Live result |
| --- | --- |
| Duplicate normalized email groups | 0 |
| Profiles with missing/blank Supabase UID | 0 |
| Deleted profiles | 0 |
| Active host profiles | 0 |
| Active admin profiles | 2 |

This is an important distinction: all 13 profiles have a UID value, but that does not mean all 13 have distinct or valid identity mappings.

Direct consequence for the proposed migration: `0019_identity_mapping_uniqueness.sql` checks for duplicate normalized UIDs before creating its unique index. The live database has one such duplicate group containing 12 profiles.

Therefore, its preflight will reject the current production data. This is an observed incompatibility, not a hypothetical risk.

Do not disable the preflight, delete profiles, or clear the conflicting UIDs indiscriminately. The approved identity crosswalk and dependent-record ownership review remain necessary.

## 4. PostgreSQL access-control audit

The live catalog checks produced several positive results.

| Security control | Verified live result |
| --- | --- |
| Public application tables | 15 |
| Tables with RLS enabled | 15/15 |
| Tables with FORCE RLS | 0/15 |
| Foreign keys | 18/18 validated |
| Unvalidated constraints | 0 |
| Invalid/not-ready public indexes | 0 |
| Direct public-table grants to anon | 0 |
| Direct public-table grants to authenticated | 0 |
| Column-level grants to browser roles | 0 |
| Public function execution grants to browser roles | 0 |

The current public policies include restrictive `citiviser_deny_direct_data_api` policies for `anon` and `authenticated`. These prevent ordinary browser-role access to the application's tables even where separate permissive policies also exist.

The 11 MCP business RPC functions are also properly constrained in the live database:

- `SECURITY INVOKER`.
- Empty `search_path`.
- Execution granted to `service_role`.
- No execution granted to `anon` or `authenticated`.

The `citiviser_mcp_access_token_hook(jsonb)` function is present. It is `SECURITY INVOKER`, has an empty `search_path`, and its execution permission is assigned to `supabase_auth_admin`, not browser roles.

There is one `SECURITY DEFINER` function in `public`: `rls_auto_enable()`. Its search path is restricted to `pg_catalog`, browser-role execution is denied, and it is attached to an enabled DDL event trigger. Its existence is not itself a finding of public exposure.

Assessment: the core Postgres permission boundary is considerably stronger than a conventional setup in which frontend roles can directly read and modify every application table under permissive RLS policies.

One qualification: RLS is enabled but not forced. Database owners and `BYPASSRLS` roles can bypass ordinary RLS. That is expected for privileged server-side operations, but it makes protection of the database connection and service credentials essential.

## 5. Live MCP and OAuth audit

**Authenticated production connection not proven**

### OAuth configuration

The live database contains:

| Component | Actual state |
| --- | --- |
| Supabase OAuth clients | 1 |
| Client registration | Manual |
| Client type | Confidential |
| Authentication method | client_secret_basic |
| Grant types | Authorization code, refresh token |
| ChatGPT redirect URI | Matches the registered callback |
| OAuth consents | 0 |
| MCP resource-client records | 1 |
| Enabled resource-client records | 0 |

The client exists, but there is no recorded consent and its resource allowlist record is disabled.

### Access-token hook

I inspected the actual PostgreSQL function definition, not merely its existence.

`public.citiviser_mcp_access_token_hook(jsonb)`:

- Checks the Auth event's authentication method.
- Reads the OAuth client ID from the signed claims.
- Looks up that client in the allowlist.
- Requires an enabled record.
- Derives the MCP resource URI from a validated Supabase issuer.
- Changes the `aud` claim only for an allowlisted OAuth client.
- Preserves the other claims.

The function has an empty search path and the intended restricted execution permission.

This is a good design.

However, three important production settings remain unverified because the connected Supabase tools cannot expose their values:

- Whether the Custom Access Token Hook is actually enabled in the Auth Dashboard.
- Whether `MCP_ALLOWED_OAUTH_CLIENT_IDS` contains the registered client.
- Whether `MCP_ALLOW_GENERIC_AUTHENTICATED_AUDIENCE` is configured.

A function existing in PostgreSQL does not prove that Supabase Auth invokes it.

Conclusion: the OAuth infrastructure is installed, but a complete authorization-code exchange, initial authenticated MCP call, refresh, consent revocation and authenticated tool execution have not been demonstrated by this audit.

### Edge Function source cross-check — 5/5 exact source matches

I retrieved the currently deployed Edge Function files and compared them byte-for-byte with GitHub `main` at `02222d3`.

| Deployed file | Source match |
| --- | --- |
| mcp/index.ts | Exact |
| mcp/protocol.ts | Exact |
| mcp/oauth_userinfo.ts | Exact |
| mcp/media.ts | Exact |
| mcp/domain.ts | Exact |

The deployed function is version 17, and all five files match the main-branch files.

This is strong evidence that the production MCP source is synchronized with the repository's `main` snapshot.

`verify_jwt=false` is deliberate here: the code implements its own issuer, expected-audience and OAuth-client allowlist validation. This is materially different from a function that simply accepts unauthenticated requests.

However, source equivalence does not replace a real authenticated production acceptance test.

## 6. Production schema versus GitHub main

**Material schema drift**

I compared the actual PostgreSQL catalog against the committed Drizzle definitions.

The previous repository audit's schema-drift findings are substantially corroborated.

### Extra production columns

There are ten production columns that are not represented in the current main-branch application schema.

| Production table | Extra columns |
| --- | --- |
| audit_log | entity_type, entity_id |
| blogs | metadata |
| bookings | metadata |
| leads | metadata |
| venues | house_rules, view_count, metadata, ai_enhanced, ai_enhanced_at |

These are not necessarily defects in the running database. The problem is that the repository does not fully describe the production database.

### Type and nullability differences

| Column | Live PostgreSQL | Main Drizzle schema |
| --- | --- | --- |
| venues.price | text | numeric |
| venues.rules | text array | text |
| leads.host_quote_amount | text | numeric |
| bookings.total_amount | text | numeric |
| bookings.advance_amount | text | numeric |
| bookings.balance_amount | text | numeric |
| leads.read_by_host | Nullable boolean | NOT NULL |
| bookings.platform_fee | Nullable integer | NOT NULL |
| blogs.ai_generated | Nullable boolean | NOT NULL |
| blogs.view_count | Nullable integer | NOT NULL |

The four nullability differences are addressed by the proposed migration in PR #134, but the extra columns and type differences require separate reconciliation.

### Venue slug uniqueness

I found another important discrepancy.

The repository's `db/schema/venues.ts` declares `venues_slug_idx` as a unique partial index.

The live database has:

```sql
CREATE INDEX venues_slug_idx
ON public.venues USING btree (slug);
```

That is a non-unique index.

There is no alternative unique venue-slug index in the live catalog.

This means the database currently does not independently guarantee unique venue slugs. With zero venues currently present, there is no existing duplicate to report, but future inserts need a database-level uniqueness constraint.

Do not assume the Drizzle definition and production behavior are equivalent.

### Existing production indexes

- 62 public indexes
- 62 valid indexes
- 19 unique indexes
- 0 invalid indexes

Supabase reports 18 unused-index findings.

These should not be deleted automatically. Some indexes support administrative queries, foreign-key operations, rare workflows or future inventory workloads. With the current business tables empty, low index usage is not sufficient justification for removal.

## 7. Migration provenance and reproducibility

The live project has two migration records that need to be treated separately.

| Migration system | Entries | Distinct hashes/versions |
| --- | --- | --- |
| Drizzle ledger | 19 | 19 |
| Supabase migration history | 24 | 24 |

The Drizzle ledger corresponds to the 19-file main repository migration sequence.

The Supabase history contains additional entries, including:

- Six executions in the `0012` family (`0012`, `0012b` through `0012f`).
- An `0014` retry.
- A manual reconciliation entry.
- Other historical migrations recorded under Supabase-specific timestamps.

This means the database's final state cannot be reproduced solely by assuming that the 19 committed Drizzle files explain every historical operation.

Other positive results:

- All 18 public foreign keys are validated.
- All 34 public constraints are validated.
- No invalid public indexes were found.
- All 15 public application tables have RLS enabled.

The migration-history problem is therefore a provenance and reproducibility issue, not evidence that all current constraints are broken.

The pending migration collision from the previous repository audit remains unresolved. Production still has 19 Drizzle entries, and the proposed identity migration's preflight would fail against current production data. Neither competing migration numbered `0019` should be applied until the Git migration sequence is reconciled.

## 8. Authentication and user lifecycle

Live Auth metrics:

| Metric | Count |
| --- | --- |
| Auth users | 5 |
| Confirmed email accounts | 5 |
| Unconfirmed email accounts | 0 |
| Google identities | 5 |
| Email identities | 1 |
| Auth sessions | 2 |
| Refresh tokens | 7 |
| OAuth clients | 1 |
| OAuth consents | 0 |
| MFA factors | 0 |
| Banned users | 0 |

There are two further points to investigate.

First: the aggregate profile inventory identifies two admin profiles, but only one is canonical. The other is part of the unresolved identity state. Its ownership and authorization history should be reviewed before any attempt to reconcile users.

Second: there are currently zero registered Supabase MFA factors. This does not tell us whether an individual user's Google account has MFA enabled, but it means the Supabase database contains no enrolled MFA factors for these users.

Do not assume that confirmed email means strong account protection.

The leaked-password protection warning is also real. However, Supabase's current documentation says this feature is available on Pro and higher plans. The organization is on Free, so this limitation is plan-related rather than merely a forgotten toggle.

## 9. Storage and backup/recovery

**Recovery readiness not demonstrated**

### Live Supabase Storage

| Metric | Value |
| --- | --- |
| Buckets | 0 |
| Objects | 0 |
| Storage policies | 0 |
| Storage migrations | 84 |

There is currently no Supabase Storage bucket or file inventory to recover.

This does not mean Citiviser has no media: Cloudinary is a separate external system, and Supabase database backups do not include objects stored through the Storage API.

### Backup capability

The organization is on Supabase Free.

According to Supabase's official database backup documentation:

- Automatic daily database backups are included in Pro, Team and Enterprise.
- Free projects are expected to maintain their own logical exports.
- Database backup restoration does not restore Storage objects deleted after the backup.
- Project deletion permanently removes the associated provider-stored data and backups.

The connected tools did not expose the project's actual backup inventory or prove that an independent off-site export exists.

Therefore: I cannot certify that Citiviser has a usable recovery point.

The previous repository audit's recovery concern remains relevant. A successful local schema replay is not equivalent to a complete production backup and restore.

A proper recovery exercise must include production data, Auth records, all required schemas, migration history, necessary extensions and a separate inventory of external Cloudinary media.

## 10. Logs and operational health

I queried the unified Supabase logs over the most recent 24-hour window.

| Source | Events |
| --- | --- |
| Supavisor | 546 |
| MCP/other Function Edge | 217 |
| Edge | 84 |
| PostgreSQL | 57 |
| Auth | 56 |
| Function logs | 52 |
| PgBouncer | 32 |
| Workflow runs | 20 |
| Realtime | 4 |
| Storage | 3 |
| Auth audit | 2 |

Notable signals:

- One PostgreSQL event contains a `syntax error` message.
- One Auth log event contains an error mention.
- Six Auth events are marked warning.
- One Supavisor event is marked warning.
- No deadlock or statement-timeout mentions were found in the queried log fields.

The PostgreSQL syntax-error finding is consistent with the issue recorded in the earlier 20 December health report.

I did not establish that this error caused service impact. It should be classified by reviewing its statement context and application request correlation.

The log connector did not expose sufficient structured error metadata to establish a complete application error rate. Consequently, I am not declaring the production application error-free.

## 11. Cross-check against the previous repository audit

| Previous finding | Live Supabase cross-check |
| --- | --- |
| Correct production project | Confirmed |
| 15 application tables | Confirmed |
| All 15 have RLS | Confirmed |
| 13 user profiles | Confirmed |
| 2 canonical profiles | Confirmed |
| 11 noncanonical profiles | Confirmed |
| 5 Auth users | Confirmed |
| 3 Auth users missing canonical profiles | Confirmed |
| 0 venues, leads and bookings | Confirmed |
| 122 blogs | Confirmed |
| 9 notifications | Confirmed |
| One OAuth client | Confirmed |
| Allowlist client disabled | Confirmed |
| Zero OAuth consents | Confirmed |
| 19 Drizzle migrations | Confirmed |
| 24 Supabase migration entries | Confirmed |
| 18 foreign-key constraints | Confirmed |
| Production/schema drift | Confirmed |
| Edge Function source is deployed from current main content | Exact match for all five files |
| Backup/recovery readiness | Not demonstrated; Free-plan limitation confirmed |

Two additional findings from this deeper audit are especially important:

- The duplicate UID problem is specifically one group of 12 profiles sharing the same UID, with 11 extra claims.
- The live venue slug index is non-unique, whereas the main-branch Drizzle definition expects a unique partial index.

## 12. Overall security and operational assessment

| Audit area | Assessment |
| --- | --- |
| Project availability | Healthy |
| PostgreSQL engine | Healthy |
| Public table RLS | Strong |
| Browser-role table permissions | Restricted |
| MCP RPC permissions | Restricted |
| Access-token hook design | Sound implementation |
| Identity integrity | Critical issue |
| Schema/source parity | Material drift |
| Migration provenance | Incomplete reproducibility |
| OAuth usability | Not proven |
| Supabase Storage | Unused |
| Managed backup capability | Not included in current plan |
| Recovery readiness | Not demonstrated |
| Performance advisories | 18 findings |

## 13. What should happen next

I recommend this precise sequence. No production schema changes should precede the identity and recovery work.

**Priority 1 — Preserve and reconcile production identity.** Obtain an independently verified, encrypted backup first. Produce a privacy-preserving identity crosswalk for the 13 profile records and five Auth users. Resolve the duplicate UID group and the noncanonical admin profile with evidence. Preserve all dependent ownership and historical records. Do not merge users based only on email.

**Priority 2 — Establish a canonical schema.** Reconcile the ten extra production columns, numeric/text differences, nullability differences and index definitions into the repository's schema source of truth. Correct the venue slug uniqueness discrepancy with an explicit duplicate preflight.

**Priority 3 — Resolve migration history.** Coordinate PR #134 and the identity migration. Establish a single ordered migration lineage and make sure the migration contract tests replay that same lineage on PostgreSQL 16 and 17.

**Priority 4 — Prove recovery.** Create a complete logical database export, verify its checksum, restore to an isolated PostgreSQL 17 environment, test the application invariants and separately inventory Cloudinary assets.

**Priority 5 — Complete OAuth acceptance.** Verify the Auth hook Dashboard configuration and Edge secrets without exposing their values. Use an isolated active staging environment to test authorization, token exchange, claims, refresh, consent approval/denial and revocation.

**Priority 6 — Improve ongoing security monitoring.** Address the Auth password-security limitation within the available plan capabilities, review privileged-account authentication and add monitoring for identity reconciliation, auth errors, database errors and MCP authorization failures.

## Final verdict

The Citiviser Supabase production infrastructure has several good security controls. Its application tables are RLS-enabled, the browser roles have no direct application-table privileges, the MCP RPCs are restricted to the server role, and the deployed MCP Edge source matches the current main snapshot.

But the project is not ready for a production identity migration or a claim of completed ChatGPT OAuth integration.

The most consequential blocker is the 12-profile duplicate UID group. The database also has material schema drift and does not have demonstrated recovery readiness.

My recommendation is to preserve production, perform reviewed identity reconciliation and establish recoverability before applying any new migration.

No production settings were changed, no migrations were applied, no Auth credentials or database passwords were read, and the database queries used for this audit returned aggregate metadata rather than customer-level personal records.
