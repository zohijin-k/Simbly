# Production dataset workflow

Development pointers and historical source approvals remain unchanged. `datasets/production/current.json`
is a distinct, currently **Blocked / zero-component** publication manifest. Startup fails closed in
production without a published verified manifest. Staging internal-data opt-in is explicitly separate.

1. Independently confirm official source/SKU/field evidence and usage scope; keep raw hash/locator/time.
2. Record explicit source reviewer, reviewedAt, evidenceUrl, redistribution and commercial approvals in
   the public source-review file. Downstream license alone does not complete this step.
3. Build review bundle with a real EngineCatalog, cleared sources, observations and one `Verified`
   reference configuration/reviewer. Include exact MPN/BIOS/power/connector/cooler/storage fields.
4. `node scripts/publish-dataset.mjs dry-run REVIEW_BUNDLE` performs contract/engine schema, source gates,
   exact field-to-catalog values and evidence SHA256 validation; makes no writes.
5. Publish on an isolated staging dataset directory with `... publish REVIEW_BUNDLE`. Single-writer lock,
   immutable data/review/manifest, reproduction check, history and atomic pointer activation protect the
   previous active catalog. New versions require new component IDs; no old revision rewriting.
6. Import at API startup in one transaction via the existing seedDataset insert-once path. Verify aggregate
   counts and authority/snapshot analysis. Keep benchmark/geometry versions separate; their existing
   import/recompute/rollback pipeline is unchanged.
7. `... rollback VERSION` rechecks original review/source clearance and data/reproduction SHA before atomic
   activation. For a live API coordinate restart/readiness and explicit versioned snapshots; switching
   pointers alone does not delete historical DB rows or change old evaluations.

Actual Phase 6: internal catalog/benchmark/geometry integrity and rollback regression executed; 15 new
field observations and prior 24 priority geometry fields retained. Public publication, production import
and production rollback are **blocked** by permission and complete-configuration evidence. Do not claim
those actions ran successfully. No review bundle is invented to force a production success.
