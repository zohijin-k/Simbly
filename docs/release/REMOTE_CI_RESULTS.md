# Remote CI Results

**Not run / Blocked.** The supplied workspace has no `.git` directory, authorized remote URL, source commit or Workflow Run URL.
Local command success is not remote CI success. No repository was initialized, pushed or connected without destination authorization.

Prepared workflow: `.github/workflows/ci.yml`, with read-only repository permission and no deployment job. It pins toolchains,
checks formatting/lint/type/contracts/core/data/prototype/docs, builds web/API, runs actual DB/security and Chromium integration,
queries advisory metadata, produces SBOM/candidate and verifies that unresolved public gates remain closed.
Evidence upload runs even on failure. External security metadata access can fail the check rather than fabricate success.

To resolve: owner selects/authorizes a repository; review source/data before commit; push reviewed source; run workflow on the
actual commit; retain successful run URL, SHA and matching source fingerprint. Reconcile runner/platform-specific outputs and
fix actual failures. Current workflow configuration has not been executed on GitHub and may need runner-specific corrections.
