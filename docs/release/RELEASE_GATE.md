# Final Release Gate

**Release Status: Release Candidate · Public release: Blocked · Deployment: not performed.**

`npm run release:gate` re-verifies the actual candidate archive and current source hashes before evaluating evidence.
Default exit 1 means blocked; `--expect-blocked` is for negative gate verification only, never release approval.
The machine result is [release-gate.json](../testing/phase7/release-gate.json).

| Area | Current acceptance | Missing evidence |
|---|---|---|
| Data | Internal integrity checks; blocked zero-row manifest | Rights, published catalog, fully verified reference, positive production import/rollback |
| Security | Local Spring/Postgres ownership, CSRF/limits and signed test issuer | Deployed issuer/Secure-cookie/session/secrets review; current support-series decision |
| Reliability | Local build/restore/artifact verification | Actual remote CI SHA/URL, HTTPS staging, deployed recovery/monitoring |
| Product | Developer Chromium flows and screenshots | External participants, cross-browser/device/manual assistive technology acceptance |
| Legal & operations | Review drafts matching current data flow | Named operator/contact, region/processors, erasure/retention, terms/notices, budget and release approval |

All gates must pass, including distinct production-runtime, product-review and dependency-support acceptance records. Local recovery/security checks are never substituted for deployed acceptance.
Operator evidence is manually reviewed, not cryptographically attested by this offline tool. Preserve the underlying
run reports and approvals with accountable reviewers. Do not fill `deploy/approvals.json` with generated success flags.
The candidate hash and source manifest are required on local/staging/security/recovery/monitoring/dataset/operator evidence;
CI requires actual Git SHA and source hash. A null Git commit cannot satisfy CI.
The tool produces a readiness decision; it does not execute a deployment or call itself Production Release.

Required operator sequence and fields: [external handoff](EXTERNAL_HANDOFF.md).
Blocker owners and individual evidence: [register](RELEASE_BLOCKERS.md).
