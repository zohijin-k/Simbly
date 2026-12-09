# Geometry data overlay

The Phase 4 catalog `real-pc-2.1.1-n2-f07f8282ff17`, its raw bytes, CPU benchmark v3 and historical Build Revisions remain unchanged. Geometry is a separate versioned overlay keyed by exact `componentVersionId` and tied to a catalog version.

## Evidence and scope

`datasets/raw/geometry/download-manifest.json` records nine downloaded manufacturer HTML pages, final URLs, collection times, byte counts and SHA-256. `observations-v1.json` is a deliberately small manual transcription of factual specifications, with field locators and configuration caveats. Original HTML is retained internally for audit; no images, CAD, mesh, manuals or descriptive copy are served to the browser. Source Registry entries `geometry-asus`, `geometry-nzxt`, `geometry-fractal`, `geometry-lianli`, `geometry-corsair` narrowly review transcribed measurement facts and identifiers. They do not grant general manufacturer database/webpage redistribution rights. Public release still requires data/legal review.

The survey includes all 97 catalog entries, including CPU and storage marked not applicable to the eight prioritized checks. GPU width and RAM height are additional engineering fields. It reports **165 applicable surveyed fields: 24 Verified, 51 Unverified, 90 Unknown**. Nine components have one or more individually verified fields; this does not make nine fully verified products. All original catalog products remain RealUnverified. Cooler count is zero; directly registered coolers remain user assertions. External dimensions, PCB sizes, conditions and derived bounds are tracked separately from those prioritized field totals.

Verified review covers ASUS Astral RTX 5090 OC, TUF RTX 5080 OC, Prime RTX 5070 OC, TUF B850-PLUS WiFi, Strix B850-I WiFi, NZXT H5 Flow CC-H52FB-01, Fractal Terra Jade FD-C-TER1N-03, Lian Li SP750 V2 Gold and Corsair FRAME 4000D RS ARGB clearances. The exact Lian Li V100RX variant and Fractal Ridge SKU were not resolved sufficiently during review; their fields remain Unverified. Terra's page reports configuration-sensitive maxima differing from the existing generic cooler value; no source value is overwritten. NZXT's top 280 mm radiator has a low-profile-memory condition. Corsair exterior dimensions were not imported because the reviewed manual table did not establish axis order.

## Commands

```sh
npm run build:core
node scripts/geometry-data.mjs dry-run
npm run data:geometry
npm run data:geometry:verify
node scripts/geometry-data.mjs rollback geometry-VERSION
python3 scripts/investigate-gpu.py
node scripts/benchmark-geometry.mjs
```

`dry-run` creates no directory or pointer. Import verifies existing catalog/raw/source gates, every original HTML hash and observation structure, exact SKU matches and units. It retains a checksummed copy of raw observations and normalized overlay. All immutable targets are preflighted before writing. Normalization and survey counts are independently recomputed before atomic pointer publication. Activation events preserve previous version and time; rollback performs all verification again. Reimport after rollback reactivates the immutable version. A failure leaves the active pointer unchanged. The workflow is single writer, like the existing hardware CLI; it has no distributed locking claim.

The manifest pins Catalog Version, observation SHA-256, normalized SHA-256 and the complete survey. `data:verify` also checks the current geometry when present. Corrections require a new observation file/version; never edit immutable normalized files, raw originals, manifests or historical revisions. The full per-part survey is in `docs/testing/phase5/geometry-verification.json`.

## GPU investigation

The retained CC0 Blender archive is audited read-only by `scripts/investigate-gpu.py`. The archive checksum and source permission are checked before scan. Findings, names, exact-board match counts, backend/Blender/script versions, sample metric and a retained submission example are written to `docs/testing/phase5/gpu-investigation.json`. These are feasibility observations, not imported GPU profiles. Device names do not establish exact board SKU, memory variant or PCB revision, so the CPU parser/profile domain stays unchanged and GPU performance stays Unsupported. Gaming FPS is Unsupported.
