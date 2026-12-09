# Disaster Recovery Verification · Phase 7

Local verification uses disposable test databases, not live user/production data. `recovery.json` and the JUnit/API log
record the executed result and elapsed time. Backup exports 14 application tables at repeatable-read isolation;
restore checks SHA256/Flyway checksums and empty target, then inserts within one transaction. Every restored table's
row JSON is compared. Corrupted/nonempty restore is rejected. A deliberately failing migration rolls back in a separate DB.

| Item | Actual state |
|---|---|
| DB backup/restore | Re-executed against two isolated temporary PostgreSQL databases; row comparison passed |
| Internal dataset rollback | Current integrity/core data regression includes immutable preflight/reproduction/rollback |
| Production dataset rollback | Not executed: no cleared published complete-reference bundle |
| Release integrity | rc.1 rechecked, rc.2 full archive + sidecar + source inventory verified |
| Application rollback | Retained rc.1 archive; operational switch/restart rollback not exercised on HTTPS staging |
| Migration recovery | Actual failure rollback in isolated DB; additive V6 retained; no destructive down-migration |
| Secret rotation | Procedure below; actual external-provider rotation not executed |
| Incident response | Procedure below; notification routes/operator and staging drill still pending |

Rotation procedure for operator review: create replacement OIDC/DB/ops credentials in selected provider; store server-only
with restricted permissions; deploy/restart on staging; test new login/owner/metrics/DB; invalidate old credentials/sessions;
verify no secret logs. Actual target/provider instructions and rollback depend on external selection. Do not print secrets
or put them in NEXT_PUBLIC variables, evidence JSON, shell command lines or the package.

Incident procedure: record request IDs/affected artifact and data versions; restrict traffic/revoke affected shares or credentials;
retain minimally necessary redacted logs; assess data exposure with operator; restore/rollback on isolated validation first;
verify health/auth/owner/data/engine and notify through approved routes; publish a factual incident report and corrective release.
No notification was sent or route invented by this task. Read [recovery runbook](../operations/RECOVERY_RUNBOOK.md).

Measured local elapsed time is not an operational RTO/RPO or availability guarantee. Scheduled encrypted backups,
retention/physical deletion, external monitoring and a deployed recovery drill remain required release gates.
