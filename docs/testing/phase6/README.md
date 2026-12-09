# Phase 6 local verification evidence

Baseline: 90 core/data/contracts +30 API/DB +23 real Chromium =143 product, prototype7.
Final counts/commands/status: `verification-summary.json`; no deleted/weakened regression tests.
All runs are local. `release-gate.json` stays Blocked. Remote CI and external HTTPS staging did not run.

| Evidence | Content |
|---|---|
| baseline-*.log | Actual pre-change full baseline |
| core-results.log / api-results.log / e2e-results.log | Final regression commands |
| secure-e2e-results.log / secure-e2e-results.json | Signed local OIDC + real API/DB + production standalone; mixed load/a11y |
| data-coverage.json / hardware-verification-summary.json | Every catalog field/identity and per-rule denominator, original state vs official review |
| gpu-investigation.json | CC0 archive rescan; no board mapping or imported GPU profiles |
| publication-dry-run.log | Expected blocked public publication; no invented license approval |
| accessibility-before.json / accessibility.json | Discovered contrast issue versus final axe subset, incomplete results, keyboard/layout |
| studio-1440.png / studio-900.png / studio-390.png / studio-dark.png | Actual production Chromium layouts |
| performance-before.json / performance.json / load.json / performance-summary.json | Unthrottled local raw observations and nearest-rank p50/p95, no capacity/SLA claim |
| recovery.json | Separate real DB restore, corrupt/nonempty rejection, measured small local drill |
| npm-audit.json / maven-vulnerability-*.json / maven-advisory-details.json | Time-specific package audits, baseline and conditional assessments |
| npm-sbom.json / maven-sbom.json | Exact dependency/license inventory |
| preservation.json | Preserved original datasets/geometry/315-run benchmark SHA inventory |
| release-artifact.json / artifact-verification.json | Candidate package / per-file SHA validation; public data excluded |
| log-audit.json | Known test secret/token-field absence in actual secure API logs |

New tests verify workload-performance exhaustive equivalence, blocked data gate, real ownership and
legacy private-component isolation, CSRF/logout/quotas/shares, restore/migration rollback and conditional
Spring advisory feature absence. Browser tests exercise full OIDC protocol with signed tokens, rather
than Mock APIs. The local test issuer is not a production identity provider.

Automated axe does not cover all WCAG or replace manual screen-reader/touch device work. Event timings
are not representative field INP. Public publication positive acceptance, remote workflow, domain/TLS,
real provider lifecycle, physical erasure/retention, uptime alert delivery and deployed recovery remain
explicitly incomplete. Intermediate failures are excluded from final pass counts.
