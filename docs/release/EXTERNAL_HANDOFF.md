# External Approval and Setup Handoff

No paid resources, account connections, pushes, public deployment or messages to third parties were performed.
These actions require actual evidence/authorization, not a timeout or assumed consent.

1. **Data**: identify rights holders and obtain source-specific redistribution/modification/commercial terms;
   reviewer/date/evidence URL are required in `datasets/production/source-reviews.json`. Clear exact SKU facts for one
   complete reference PC including cooler/BIOS/connectors/storage/geometry. Do not publish the entire development dataset.
2. **Repository**: provide an authorized Git destination and publishing approval. Review files for unapproved raw datasets
   before first commit. Initialize/import intentionally, commit the reviewed source, run `.github/workflows/ci.yml`,
   retain successful run URL and actual commit SHA. This task did not create a fictitious commit.
3. **Staging**: select provider, region, domain, resource sizes, DB/backup retention, logging and issuer. Obtain an actual
   vendor quote and approve the cost ceiling before connecting billing. Use separate DB and credentials, TLS edge,
   fixed redirect URI `https://HOST/api/v1/auth/callback/simbly`, Secure cookies, loopback/private API and engine paths.
   The current candidate intentionally cannot start as a public purchasing service without a cleared production catalog.
4. **Acceptance**: use a new version after data/runtime packaging changes. Record its SHA and source hash. Repeat all
   user tasks and negative auth/ownership/CSRF/share/quota checks on actual HTTPS. Restore a disposable staging DB,
   exercise dataset/application rollback, secret rotation and incident alerts. Retain URLs/reports and measurements.
5. **Privacy**: provide operator/contact, jurisdictions, actual issuer/processors/storage locations and transfer terms.
   Choose enforceable retention and physical erasure including immutable snapshots/backups. Implement and test it,
   then review [privacy](../legal/PRIVACY_POLICY.md), [terms](../legal/TERMS_OF_SERVICE.md), notices and budget.
6. **Approval record**: copy the example only after evidence exists. Bind local/staging/security/recovery/dataset/monitoring/
   operator/runtime/product/dependency-support decisions to exact `artifactSha256` and `sourceSha256`; record CI run and commit. Retain accountable reviewer
   details in approval attachments. Run the gate. Any required open register item continues to block release even if a
   manual evidence field was incorrectly checked.
7. **Public deployment**: only after all gates and explicit operator approval, switch a verified artifact, smoke-test
   public HTTPS/auth/catalog/API/engine/optimizer/performance/assembly/persistence/sharing/health/logging/alerts.
   Apply rollback on serious failure. Only then record actual URL and status (Closed Beta/Public Beta/Production as approved).

No GitHub/live-service link is fabricated. No v1.0.0 tag is issued to imply readiness.
