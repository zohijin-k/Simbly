# Phase 6C · Security, Reliability & Product Quality

2026-11-26 KST. [Threat model](operations/THREAT_MODEL.md), [dependency review](release/DEPENDENCY_REVIEW.md),
[recovery](operations/RECOVERY_RUNBOOK.md), [ADR0009](adr/0009-production-boundaries-and-oidc.md).

Implemented Spring Security OIDC code flow, server sessions/CSRF/logout, server-derived ownership on
build/revision/branch/restore/comparison/list, guest migration, private custom-component ownership,
revision-scoped expiring share/read/revoke/duplicate. Local regression retains an explicitly loopback-only
legacy mode; deployment profiles reject security bypass/fixtures. No password store or custom token crypto.

Limits: actual body256KiB including chunked, JSON depth48/string32KiB/number128/duplicate rejection,
HTTP240/min source bucket (global behind local proxy), search3s/100k nodes/3 results/500 components/
200 price observations, engine pool2, owner quotas guest6/account20 per minute. Safe errors/request IDs,
readiness, metrics token, structured deployed logs. No public admin/import endpoint.

Backups export14 application tables in one consistent transaction and restore into an independent,
empty, migrated database; checksums/migration mismatch/nonempty target/corruption are rejected.
Separate failed migration verifies PostgreSQL rollback without a residual table or successful history.
Existing save-fault, FK, idempotency and concurrent head tests retained.

UI keeps the existing design. Account/share dialog, public read-only revision screen and draft legal/data
pages are connected. Fixed dark-transition button contrast and restored mobile access to the account
button. Actual Chromium checks landing, account dialog, mobile dark Studio, keyboard/escape/focus and
1440/900/390 widths. Automated axe results and PNGs retained; no full accessibility certification,
screen-reader/real touch-device acceptance or representative field INP claimed.

Dependency audit: npm0 reported; Maven initially7 matching packages, patched five dependency families;
remaining WebMVC6.2.19 has two conditional not-affected assessments with official references, feature-
absence tests and expiry. Do not call it zero Maven advisories. Broad-release framework support review,
external provider/HTTPS, operator retention and physical account-snapshot erasure remain incomplete.
Guest local drafts persist until the user/browser clears them; server guest builds can become inaccessible
after session expiry/restart, and automatic physical retention cleanup is not yet implemented.
