# Hardware verification report · internal review v1

All 97 existing catalog rows were surveyed by category and every existing specification field.
Machine evidence: `docs/testing/phase6/data-coverage.json` includes per-part model, stored MPN,
manufacturer-SKU status, field observed/normalized values, source, evidence, verification date,
version, original catalog state and agreement. `datasets/release-review/field-observations-v1.json`
is a separate official review, not an overwrite of immutable catalog or geometry data.

| Category | Catalog parts |
|---|---:|
| CPU | 24 |
| GPU | 19 |
| Motherboard | 11 |
| Memory | 11 |
| Storage | 12 |
| PSU | 9 |
| Case | 11 |
| Cooler | 0 |

Catalog specification namespace: **408 fields = 10 reviewed Verified + 332 Unverified + 66 Unknown**.
The internal supplemental review contains **15 observations**, including 3 identity observations and
2 extra motherboard slot fields outside the original spec namespace. It includes a previously reviewed
board form factor; do not add it blindly to the Phase 5 count. Official MPNs are separately identified
for CPU 100-100000719WOF and memory CMK32GX5M2E6000Z36. Stored `source-id:*` values are import identifiers,
not manufacturer SKUs. Full products verified: **0**. Full reference configurations verified: **0**.

Original priority geometry survey remains **165 fields: 24 Verified / 51 Unverified / 90 Unknown**,
9 partially reviewed parts. Derived bounds and duplicate representations are not additional independent
verified specs. All raw page/hash/locator evidence remains reproducible. The 97-row catalog, Blender
CPU versions and geometry overlay remain byte-preserved; current file SHA inventory is retained.

Official CPU review confirms model/MPN/socket/DDR5/max memory; memory review confirms exact kit/DDR5/
capacity; board review confirms AM5/B850/DDR5/capacity/form factor/M.2/SATA counts. Capacity is normalized
to binary bytes for memory. Slot availability still depends on selected CPU/lane sharing, and installed
BIOS is not inferred. These observations do not establish complete compatibility.

Attempts: AMD and exact Corsair kit pages downloaded and hashed. Samsung product endpoint redirected to
a generic Korean listing: **not product evidence**. Noctua returned HTTP429: **no verification** and no
access-limit bypass. Original manufacturer-page files were recollected after excluding them from the
formatter; published review hashes are checked against the retained original response bytes.

Reference PC effort remains incomplete: CPU + board + memory core fields and existing GPU/case/PSU
spatial observations exist, but exact PSU connector topology, installed BIOS membership, storage SKU/
interface mapping, cooler dimensions/socket and other mandatory fields do not all have evidence.
A user-entered cooler can exercise the product but cannot make the reference PC independently verified.
This is a release blocker, not an all-97 completion claim.

Coverage by every registered constraint rule and prioritized geometry relation, with explicit denominators,
is in data-coverage.json. Known-value availability and independent official verification are separate.
CPU performance covers 18 distinct mapped components / 23 condition profiles / 2,627 measurements.
Only matching conditions and sample gates participate in optimization. Public market-price coverage is 0;
private user observations are not counted as public prices.
