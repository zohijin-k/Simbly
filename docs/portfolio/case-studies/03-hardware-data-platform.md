# Case Study 3 · Hardware Data Platform

A source URL and a known number are insufficient evidence that a purchasable SKU has been verified or may be redistributed.
The pipeline retains original bytes and SHA256, normalizes units to integer µm/mW/bytes and records exact component-version
IDs, source and field provenance. Known, Unknown, Unsupported and NotApplicable remain distinct. A chip-family benchmark
is not silently attributed to every vendor board.

The retained catalog contains 97 sourced rows, no real cooler, and incomplete BIOS/connector/storage evidence. Official
reviews add selected facts without overwriting immutable hardware versions. Geometry overlays and empirical benchmarks
have separate pointers/manifests; aggregate measurements can be recomputed from the retained official ZIP selection.
Manufacturer model aliases require reviewed mapping; imported source IDs are not asserted to be manufacturer MPNs.

Development source approval and public redistribution approval are separate. Phase 7's public policy checks all published
Known fields, exact evidence hashes, duplicate observations, public source reviewer/date/modification/commercial clearance,
reference-required fields and actual full compatibility. Realpath checks reject symlink escapes. Public prices need their
own clearance. This fails closed and is not a substitute for a rights holder or legal review.

Existing internal import uses transaction/immutable version insertion, preflight checks and atomic pointer activation;
rollback re-verifies immutable original inputs. Positive public publication/import/rollback still cannot be accepted because
no cleared complete reference bundle exists. The production manifest therefore remains Blocked with zero components.

Engineering result: data integrity and rights uncertainty are visible rather than hidden by a larger catalog count.
CPU profiles derive from 2,627 retained measurements/23 condition groups; GPUs remain unsupported despite many raw rows.
See [license review](../../release/DATA_LICENSE_AUDIT.md), [publication](../../release/DATA_PUBLICATION.md),
and `scripts/data-integrity.mjs`, `hardware-data.mjs`, `production-policy.mjs` for actual mechanisms.
