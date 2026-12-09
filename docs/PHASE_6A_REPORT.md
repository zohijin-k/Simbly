# Phase 6A · Data Verification & Release Scope

2026-11-26 KST. Completed local audit and release boundary; public data publication **Blocked**.

[Release scope](release/RELEASE_SCOPE.md), [field verification](release/HARDWARE_VERIFICATION.md),
[public licensing audit](release/DATA_LICENSING_AUDIT.md), [publication workflow](release/DATA_PUBLICATION.md).
Survey: 97 parts, 408 original catalog fields: 10 Verified / 332 Unverified / 66 Unknown in the separate
review. Supplemental official observations 15; exact manufacturer MPNs confirmed for 2 parts.
Prior priority geometry 24 Verified / 51 Unverified / 90 Unknown remains unchanged. No fully verified part
or full reference configuration. Known source data is not automatically independently verified.

Production manifest is separate, Blocked, 0 components; historical internal registry approvals remain
unchanged for reproducibility. Public review does not inherit a downstream CC BY grant as upstream
clearance. Official Blender retained CC0 evidence is eligible independently; manufacturer pages and
raw HTML/images/CAD do not get a blanket redistribution grant. Notices and npm/Maven SBOMs recorded.

Actual commands: `npm run release:data`, `npm run data:verify`,
`node scripts/publish-dataset.mjs dry-run` (expected Blocked exit2), manufacturer review and raw hash checks.
Existing import/rollback regressions retained and executed. Production publication/import/rollback were
not executed with approved real data. Publisher positive production acceptance remains pending a cleared
review bundle; it is not certified by the blocked dry-run. No legal/commercial authorization was fabricated.
