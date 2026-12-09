# Backup, rollback and incidents

`node scripts/recovery.mjs backup /secure/path/backup.json` uses an explicit
`SIMBLY_RECOVERY_DATABASE_URL` (Postgres URI, not JDBC) and a repeatable-read read-only transaction.
It writes a consistent logical export of 14 application tables, Flyway version/checksum metadata,
mode-0600 file and SHA256 sidecar. Do not pass a credential URI as a command-line argument.

Provision a separate **empty, pre-migrated** database with the same Flyway migration checksums;
point the recovery URL at that database and run `node scripts/recovery.mjs restore BACKUP`.
The tool verifies checksum, table allowlist/schema, migration metadata, target emptiness and commits
all rows in one deferred-constraint transaction. It refuses a nonempty target, never truncates, never
disables immutable triggers and does not modify the source. Compare revision/snapshot/share/owner
rows, run FK and application readiness/owner checks, then obtain operator approval before switching
production connection strings. Backup data is sensitive even though passwords are not collected.

Actual test: `SecurityAcceptanceTest.backupRestoresIntoIndependentMigratedDatabaseAndRejectsCorruption`,
two isolated databases in a temporary PostgreSQL cluster; record in testing/phase6/recovery.json.
Measured duration is for that small test, not a production RTO. It does not cover large DBs, extensions,
roles, PITR or disaster recovery across regions. Production should use managed snapshots/PITR or
pg_dump in addition to this portable application export after infrastructure is selected.

Dataset backup: retain immutable catalog/benchmark/geometry manifests + raw evidence internally,
SHA256 and current pointers separately. Existing hardware/geometry CLI rollback revalidates sources,
raw/normalized checksum and schema before atomic pointer replacement. Preserve historical versions
needed by Revision contexts. Never rewrite old datasets to correct a fact: publish a new version.

Proposed operational retention: nightly DB + prior 7 daily / 4 weekly encrypted copies, dataset versions
for all retained revisions; this is a draft, **not an active schedule**. Define region, key ownership,
delete requests, expiry and restore drills before enabling it. No guaranteed RPO/RTO is claimed.

Incident sequence: restrict edge access, keep old artifact and DB intact, record request ID/time,
inspect status/error/optimization/DB probe metrics and structured logs without copying tokens;
check liveness/readiness, disk, process count and DB pool; revoke exposed share links or sessions;
use a known previous application artifact with compatible additive schema; restore into a new DB
if integrity is uncertain. Revalidate ownership, revisions, catalog version and readiness. Record cause,
blast radius, actual recovery time and corrective tests before reopening. Never blindly undo Flyway V6
or apply a destructive migration to live data. Escalate to the operator for secret rotation/deployment.
