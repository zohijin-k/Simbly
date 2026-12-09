# Phase 7 Evidence

Date: 2026-11-26 KST. Actual local environment; no remote CI, HTTPS staging or deployment.

- `baseline-core.log`, `baseline-api.log`: rerun existing 92 core/data/contracts + 42 API tests.
- `local-checks.json` plus named logs: actual command exit codes for final format/lint/type/contracts/core/data/prototype/docs.
- `api.log`, `junit/`, `recovery.json`: actual separate temporary database tests/restore and migration-failure recovery.
- `e2e-results.json`, `e2e.log`: final complete Chromium reporter; `e2e-initial.*`/`e2e-second.log` retain audit test errors.
- `secure-e2e-results.json`, `secure-e2e.log`, `oidc-flow.json`, `oidc-negative.json`: standalone frontend plus signed test provider,
  private-resource protection, migration/sharing, invalid token/state/redirect scenarios.
- `screenshots/`, `regression/`, `account.png`, `shared-build.png`, `studio-*.png`: actual browser output with fixture/real scope visible.
- `accessibility.json`, `screen-review.json`, `performance.json`, `load.json`: local automatic subset/counters, not field/SLA evidence.
- `reference-build.json`: deliberately incomplete 7-part actual catalog candidate, not a verified/purchased/assembled PC.
- `rc1-audit.json`, `artifact-verification.json`, `release-artifact.json`, `release-gate.json`: original/new archive integrity and blocked gate.
- `npm-audit.json`, `maven-vulnerability-audit.json`, `*-sbom.json`: fresh external advisory inventory and dependency metadata.
- `baseline-hashes.json`, `preservation.json`, `benchmark-review.json`: prior dataset/benchmark/rc.1 comparison.
- `verification-summary.json`: machine summary; only final executed passes are counted. Artifact/source binding is added after packaging.

Initial sandbox Maven cache/network restrictions were retried with approved local execution/network access.
The inherited API harness wrote Phase 6 recovery timing during the first baseline run; its fresh output is copied to
`baseline-recovery.json`. Subsequent harness outputs use Phase 7. The preservation report explicitly identifies this historical
file change rather than claiming every historical byte was preserved. Original rc.1 archive, datasets and benchmark evidence
must remain unchanged.
