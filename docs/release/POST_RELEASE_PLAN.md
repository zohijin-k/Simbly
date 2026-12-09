# Post-release Operating Plan

Activation is conditional on all gates and operator approval. No on-call or hosted issue endpoint is active yet.

| Work | Trigger / proposed cadence | Responsible role | Evidence |
|---|---|---|---|
| Bug reporting | Reviewed repository Issues once owner publishes it | Maintainer | Template includes revision/data version/request ID; never secrets/share tokens |
| Triage | On reports; outage/security first | Operator + maintainer | Severity, reproduction, owner, next action |
| Hardware corrections | Source change/user evidence; scheduled review after sources selected | Data reviewer | Exact SKU/field evidence, rights review, new immutable version |
| Dataset update | Accepted correction only | Data engineer | Dry-run/reproduction, reference acceptance, import/rollback receipt |
| Dependency/security update | Before every release and new advisory | Maintainer | Lock/SBOM/audit/VEX; expiring assessment review |
| Monitoring | Alert on readiness/error/engine-limit anomalies | Operator | Actual notification route, incident ticket and drill |
| Backups | Approved retention schedule, periodic restore drill | Operator | Encrypted storage/access, full restore comparison; measured recovery only |
| User feedback | After consented sessions | Product owner | Findings separated from developer scenarios |
| Release notes | Each candidate/deployment | Maintainer | Artifact SHA, actual commit/run URL, support changes and remaining limits |

GPU/FPS/live pricing/precise geometry remain [roadmap](../../ROADMAP.md) items, not launch-time extra features.
