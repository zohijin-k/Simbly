# Phase 6D · CI/CD, Deployment & Observability

2026-11-26 KST. Configuration and local validation implemented. **No remote CI, external staging or
public production deployment was performed.** Supplied folder is not a Git repository and has no remote.
No cloud account/domain/issuer credentials, region, billing authorization or live deployment approval.

Minimal deployment: loopback standalone Next + existing JVM modular API + PostgreSQL + bounded Node CLI,
TLS edge/system service supervision, versioned files. Configs separate dev/test/staging/production,
fixtures default off in deployed profiles; public catalog startup fails closed. [Deployment guide](operations/DEPLOYMENT.md)
compares managed platform versus private host and documents the unpriced cost formula. No paid service
was created; no monthly cost or throughput guarantee is invented.

CI runs format/lint/types/contracts/core/API/DB/browser/secure/load/a11y/data/checksums, npm and Maven
package audits, SBOM and release candidate packaging. Node26.13.1/npm11.20.0/Java21.0.12.1/Maven3.10.0
are pinned; Maven distribution SHA512 recorded. Failure stops candidate generation. No deployment job
bypasses pending public data/remote HTTPS/owner gates. Workflow file is not evidence of remote success.

Artifacts: standalone frontend/static assets, APIJAR, independent engineJS, migrations, blocked production
manifest, deployment examples, npm/Maven SBOMs and SHA256 inventory. Internal catalog/raw HTML/fixtures/
synthetic/test issuer/secrets excluded. This is an internal candidate, intentionally not a public-ready
installation; positive publication and approved runtime dataset integration require a later verified bundle.

Local real integration uses a signed OIDC test provider, actual Spring/Postgres and production standalone
frontend; it is neither Mock-API-only nor external HTTPS staging. Load measures own isolated databases
and loopback services only. See performance/load raw and summary files; no maximum users claim.

[Monitoring](operations/MONITORING.md) provides safe logs, request IDs, request/engine/optimization/DB-probe/
OIDC/heap metrics and readiness actual engine execution. Host dashboards, real uptime/on-call, per-query
DB tracing, import-failure monitoring, backup schedule/encryption/region and production RTO/RPO are pending
infrastructure configuration. Restore drill executed locally; no deployed recovery SLA claimed.

Release JAR excludes development embedded PostgreSQL binaries using the official Boot repackage exclusion; Maven dev/test launchers keep their dependencies. Actual before/after bytes and shipped libraries are in testing/phase6/packaging-size.json.
